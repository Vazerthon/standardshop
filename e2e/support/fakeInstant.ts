import { randomUUID } from "node:crypto";
import type { WebSocketRoute } from "@playwright/test";
import schema from "../../src/instant.schema";

/**
 * An in-memory stand-in for the InstantDB server.
 *
 * It speaks enough of InstantDB's protocol for the real client library to log
 * in, query, write and sync. Data is held as InstantDB holds it, in "triples":
 * [entity id, attribute id, value, time].
 *
 * It enforces the real server's rules that have caught us out before; see
 * `transact`. It does not run queries: every query is sent all the data, and
 * the client library filters it, as it does when offline.
 */

type Lookup = [attributeId: string, value: unknown];
type EntityRef = string | Lookup;
type Triple = [entity: string, attribute: string, value: unknown, time: number];
type Step = [op: string, ...args: unknown[]];

interface Attribute {
  id: string;
  "forward-identity": [id: string, entity: string, label: string];
  "reverse-identity"?: [id: string, entity: string, label: string];
  "value-type": "blob" | "ref";
  cardinality: "one" | "many";
  "unique?": boolean;
  "index?": boolean;
  [other: string]: unknown;
}

export type EntityName = Exclude<keyof typeof schema.entities, "$users">;

/** A record as the tests see it: its values, and the ids it links to by label. */
export interface StoredRecord {
  id: string;
  links: Record<string, string[]>;
  // Values are whatever the app saved, so tests compare rather than trust them
  [field: string]: unknown;
}

interface Connection {
  socket: WebSocketRoute;
  queries: unknown[];
  device: DeviceLink;
}

/** One device's connection to the server, so that it can go offline by itself. */
export interface DeviceLink {
  online: boolean;
}

/** The server turning down a write, as opposed to a mistake in this fake. */
class Rejection extends Error {}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

const attributesFromSchema = (): Attribute[] => {
  const attribute = (
    entity: string,
    label: string,
    options: Partial<Attribute> = {},
  ): Attribute => ({
    id: randomUUID(),
    "forward-identity": [randomUUID(), entity, label],
    "value-type": "blob",
    cardinality: "one",
    "unique?": false,
    "index?": false,
    catalog: "user",
    ...options,
  });

  const fields = Object.entries(schema.entities).flatMap(([entity, { attrs }]) => [
    attribute(entity, "id", { "unique?": true }),
    ...Object.entries(attrs).map(([label, definition]) =>
      attribute(entity, label, {
        "unique?": !!definition.config.unique,
        "index?": !!definition.config.indexed,
        "checked-data-type": definition.valueType,
        "required?": definition.required,
      }),
    ),
  ]);

  const links = Object.values(schema.links).map(({ forward, reverse }) =>
    attribute(String(forward.on), forward.label, {
      "value-type": "ref",
      cardinality: forward.has,
      "unique?": (reverse.has as string) === "one",
      "reverse-identity": [randomUUID(), String(reverse.on), reverse.label],
    }),
  );

  return [...fields, ...links];
};

export class FakeInstant {
  static readonly MAGIC_CODE = "123456";

  readonly user = {
    id: randomUUID(),
    email: "test@example.com",
    refresh_token: randomUUID(),
  };

  /** Writes the server turned down. Tests fail if any are left here. */
  readonly rejections: string[] = [];

  /** Set to make the server fail to send the login email. */
  failMagicCodes = false;

  private readonly attributes = new Map(
    attributesFromSchema().map((attribute) => [attribute.id, attribute]),
  );
  private triples: Triple[] = [];
  private transactionId = 0;
  private readonly connections = new Set<Connection>();

  // ---- What tests use to set up and inspect data ----

  /** Saves a record directly, owned by the test user, and returns its id. */
  create(
    entity: EntityName,
    values: Record<string, unknown>,
    links: Record<string, string> = {},
  ): string {
    const id = randomUUID();
    const add = (e: string, a: Attribute, v: unknown) =>
      this.triples.push([e, a.id, v instanceof Date ? v.toISOString() : v, Date.now()]);

    add(id, this.field(entity, "id"), id);
    for (const [label, value] of Object.entries(values)) {
      if (value !== undefined) add(id, this.field(entity, label), value);
    }
    for (const [label, target] of Object.entries({ owner: this.user.id, ...links })) {
      const { attribute, reversed } = this.link(entity, label);
      if (reversed) add(target, attribute, id);
      else add(id, attribute, target);
    }
    return id;
  }

  /** Every saved record of one kind, including soft-deleted ones. */
  records(entity: EntityName): StoredRecord[] {
    const idField = this.field(entity, "id").id;
    return this.triples
      .filter(([, attribute]) => attribute === idField)
      .map(([id]) => this.describe(id, entity));
  }

  /** The one record matching `values`. Fails if there are none, or several. */
  record(entity: EntityName, values: Record<string, unknown>): StoredRecord {
    const matches = this.records(entity).filter((record) =>
      Object.entries(values).every(([field, value]) => same(record[field], value)),
    );
    if (matches.length !== 1) {
      throw new Error(
        `Expected one ${entity} record matching ${JSON.stringify(values)}, found ${matches.length}`,
      );
    }
    return matches[0];
  }

  // ---- What the app talks to ----

  /** Answers a login request. Returns the status and body to reply with. */
  authenticate(path: string, body: { code?: string } | null) {
    if (path.endsWith("/send_magic_code")) {
      return this.failMagicCodes
        ? { status: 500, json: { message: "Could not send email" } }
        : { status: 200, json: { sent: true } };
    }
    if (path.endsWith("/verify_magic_code") && body?.code !== FakeInstant.MAGIC_CODE) {
      return { status: 400, json: { type: "record-not-found", message: "Record not found: app-user-magic-code" } };
    }
    return { status: 200, json: { user: this.user } };
  }

  connect(socket: WebSocketRoute, device: DeviceLink) {
    // Offline, leave the socket hanging, as on a very weak signal. Closing it would
    // make the client switch to server-sent events, which this fake doesn't support.
    if (!device.online) return;

    const connection: Connection = { socket, device, queries: [] };
    this.connections.add(connection);

    socket.onClose((code, reason) => {
      this.connections.delete(connection);
      void socket.close({ code: code ?? 1000, reason });
    });
    socket.onMessage((message) => {
      if (device.online) this.receive(connection, JSON.parse(String(message)));
    });
  }

  disconnect(device: DeviceLink) {
    for (const connection of this.connections) {
      if (connection.device !== device) continue;
      this.connections.delete(connection);
      void connection.socket.close();
    }
  }

  private receive(connection: Connection, message: Record<string, unknown>) {
    const reply = (body: object) =>
      connection.socket.send(
        JSON.stringify({ "client-event-id": message["client-event-id"], ...body }),
      );

    switch (message.op) {
      case "init":
        return reply({
          op: "init-ok",
          "session-id": randomUUID(),
          attrs: [...this.attributes.values()],
          auth: { user: this.user },
        });
      case "add-query":
        connection.queries.push(message.q);
        return reply({
          op: "add-query-ok",
          q: message.q,
          result: this.queryResult(),
          "processed-tx-id": this.transactionId,
        });
      case "remove-query":
        connection.queries = connection.queries.filter((q) => !same(q, message.q));
        return;
      case "transact":
        try {
          this.transact(message["tx-steps"] as Step[]);
        } catch (error) {
          if (!(error instanceof Rejection)) throw error;
          this.rejections.push(error.message);
          return reply({
            op: "error",
            status: 400,
            type: "validation-failed",
            message: error.message,
            "original-event": message,
          });
        }
        reply({ op: "transact-ok", "tx-id": this.transactionId });
        return this.refreshEveryone();
    }
  }

  private queryResult() {
    return [
      { data: { "datalog-result": { "join-rows": [this.triples] } }, "child-nodes": [] },
    ];
  }

  private refreshEveryone() {
    for (const { socket, queries } of this.connections) {
      socket.send(
        JSON.stringify({
          op: "refresh-ok",
          attrs: [...this.attributes.values()],
          "processed-tx-id": this.transactionId,
          computations: queries.map((query) => ({
            "instaql-query": query,
            "instaql-result": this.queryResult(),
          })),
        }),
      );
    }
  }

  // ---- Writing, with the real server's rules ----

  /**
   * Applies a transaction, or throws a Rejection and changes nothing.
   *
   * As on the real server, steps are grouped by kind, in the order each kind
   * first appears, and each group is applied in one go. So a unique value can't
   * be freed and reused by updates in one transaction, and an entry can only
   * move between items if it is unlinked by an earlier kind of step.
   */
  transact(steps: Step[]) {
    const original = this.triples;
    const created = new Map<string, string>();
    const touched = new Set<string>();

    try {
      for (const kind of new Set(steps.map(([op]) => op))) {
        const beforeGroup = this.triples;
        for (const [op, ...args] of steps) {
          if (op !== kind) continue;
          if (op === "add-triple") this.add(args, beforeGroup, created, touched);
          else if (op === "retract-triple") this.retract(args, created, touched);
          else if (op === "delete-entity") throw new Rejection("Permission denied: records can't be deleted");
          else if (op === "add-attr") throw new Rejection(`Permission denied: unknown field ${JSON.stringify(args)}`);
          else throw new Error(`The fake InstantDB doesn't support "${op}" yet`);
        }
      }
      for (const entity of touched) this.checkOwner(entity);
    } catch (error) {
      this.triples = original;
      throw error;
    }
    this.transactionId++;
  }

  private add(
    [ref, attributeId, rawValue, options]: unknown[],
    beforeGroup: Triple[],
    created: Map<string, string>,
    touched: Set<string>,
  ) {
    const attribute = this.attribute(attributeId as string);
    const [, , label] = attribute["forward-identity"];

    const existing = this.resolve(ref as EntityRef, created);
    if (!existing && (options as { mode?: string } | undefined)?.mode === "update") {
      throw new Rejection("Can't update a record that doesn't exist");
    }
    const entity = existing ?? randomUUID();
    if (!existing) {
      created.set(JSON.stringify(ref), entity);
      const [lookupField, lookupValue] = ref as Lookup;
      this.triples = [...this.triples, [entity, lookupField, lookupValue, Date.now()]];
    }
    touched.add(entity);

    let value = rawValue;
    if (label === "id") {
      value = entity;
    } else if (attribute["value-type"] === "ref" && Array.isArray(rawValue)) {
      value = this.resolve(rawValue as Lookup, created);
      if (!value) throw new Rejection(`Can't link to a record that doesn't exist: ${label}`);
    }

    const heldByAnother = ([e, a, v]: Triple) =>
      a === attribute.id && e !== entity && same(v, value);
    if (
      attribute["unique?"] &&
      (beforeGroup.some(heldByAnother) || this.triples.some(heldByAnother))
    ) {
      throw new Rejection(`\`${label}\` is unique and already used: ${JSON.stringify(value)}`);
    }

    this.triples = [
      ...this.triples.filter(
        ([e, a, v]) =>
          !(e === entity && a === attribute.id && (attribute.cardinality === "one" || same(v, value))),
      ),
      [entity, attribute.id, value, Date.now()],
    ];
  }

  private retract(
    [ref, attributeId, rawValue]: unknown[],
    created: Map<string, string>,
    touched: Set<string>,
  ) {
    const entity = this.resolve(ref as EntityRef, created);
    if (!entity) return;
    touched.add(entity);
    const value = Array.isArray(rawValue) ? this.resolve(rawValue as Lookup, created) : rawValue;
    this.triples = this.triples.filter(
      ([e, a, v]) => !(e === entity && a === attributeId && same(v, value)),
    );
  }

  /** The access rules in src/instant.perms.ts: you can only write what you own. */
  private checkOwner(entity: string) {
    const type = this.triples
      .filter(([e]) => e === entity)
      .map(([, a]) => this.attribute(a)["forward-identity"])
      .find(([, , label]) => label === "id")?.[1];
    if (!type) throw new Rejection(`A write left record ${entity} without an id`);
    if (type === "$users") return;
    const owner = this.describe(entity, type as EntityName).links.owner;
    if (!same(owner, [this.user.id])) {
      throw new Rejection(`Permission denied: ${type} record has the wrong owner`);
    }
  }

  // ---- Reading ----

  private resolve(ref: EntityRef, created?: Map<string, string>): string | undefined {
    if (!Array.isArray(ref)) return ref;
    const [attributeId, value] = ref;
    return (
      created?.get(JSON.stringify(ref)) ??
      this.triples.find(([, a, v]) => a === attributeId && same(v, value))?.[0]
    );
  }

  private attribute(id: string): Attribute {
    const attribute = this.attributes.get(id);
    if (!attribute) throw new Rejection(`Unknown attribute ${id}`);
    return attribute;
  }

  private field(entity: string, label: string): Attribute {
    const found = [...this.attributes.values()].find(
      ({ "forward-identity": [, on, name] }) => on === entity && name === label,
    );
    if (!found) throw new Error(`No field ${entity}.${label} in the schema`);
    return found;
  }

  private link(entity: string, label: string) {
    for (const attribute of this.attributes.values()) {
      const [, on, name] = attribute["forward-identity"];
      if (attribute["value-type"] !== "ref") continue;
      if (on === entity && name === label) return { attribute, reversed: false };
      const reverse = attribute["reverse-identity"];
      if (reverse?.[1] === entity && reverse[2] === label) return { attribute, reversed: true };
    }
    throw new Error(`No link ${entity}.${label} in the schema`);
  }

  private describe(id: string, entity: EntityName): StoredRecord {
    const record: StoredRecord = { id, links: {} };
    for (const attribute of this.attributes.values()) {
      const [, on, label] = attribute["forward-identity"];
      const reverse = attribute["reverse-identity"];
      const isLink = attribute["value-type"] === "ref";
      if (on === entity) {
        const values = this.triples
          .filter(([e, a]) => e === id && a === attribute.id)
          .map(([, , v]) => v);
        if (isLink) record.links[label] = values as string[];
        else if (values.length) record[label] = values[0];
      }
      if (reverse?.[1] === entity) {
        record.links[reverse[2]] = this.triples
          .filter(([, a, v]) => a === attribute.id && v === id)
          .map(([e]) => e);
      }
    }
    return record;
  }
}
