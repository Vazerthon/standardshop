import { db } from "@/lib/db";
import { itemKey, normaliseItemName } from "@/lib/itemName";
import { formatDistanceToNow, max } from "date-fns";
import { useCurrentUser } from "../auth/useAuthStore";
import { ShoppingListItem } from "../shopping-list/useShoppingList";

interface HistoryRecord {
  id: string;
  purchaseDate: Date;
  quantity: number;
}

export interface Item {
  id: string;
  name: string;
  history: HistoryRecord[];
  distanceSinceLastPurchase?: string;
  purchaseCount: number;
  typicalPurchaseInterval?: string;
  typicalQuantity: number;
}

const distanceSinceLastPurchase = (items: ShoppingListItem[]) => {
  if (!items || items.length === 0) return undefined;
  const mostRecentPurchaseDate = max(
    items.map((item) => item.checkedAt).filter(Boolean) as Date[],
  );
  return formatDistanceToNow(mostRecentPurchaseDate, { addSuffix: true });
};

const getTypicalQuantity = (history: HistoryRecord[]) => {
  if (history.length === 0) return 0;
  const totalQuantity = history.reduce((sum, record) => sum + record.quantity, 0);
  return Math.round(totalQuantity / history.length);
};

const calculateTypicalPurchaseInterval = (history: HistoryRecord[]) => {
  if (history.length < 2) return undefined;
  const sortedHistory = history.sort((a, b) => a.purchaseDate.getTime() - b.purchaseDate.getTime());
  const intervals = sortedHistory.slice(1).map((record, index) => {
    const previousRecord = sortedHistory[index];
    return record.purchaseDate.getTime() - previousRecord.purchaseDate.getTime();
  });
  const averageInterval = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
  const averageIntervalInDays = Math.round(averageInterval / (1000 * 60 * 60 * 24));
  return averageIntervalInDays;
};

const mapItemsWithHistory = (data: any): Item[] =>
  data?.items.map((item: any) => {
    const history = item?.shopListItems?.map((shopListItem: any) => ({
      id: shopListItem.id,
      purchaseDate: new Date(shopListItem.checkedAt),
      quantity: shopListItem.quantity,
    })) || [];

    return ({
      id: item.id,
      name: item?.name,
      distanceSinceLastPurchase: distanceSinceLastPurchase(item?.shopListItems),
      purchaseCount: item?.shopListItems?.length || 0,
      typicalPurchaseInterval: calculateTypicalPurchaseInterval(history),
      typicalQuantity: getTypicalQuantity(history),
      history,
    })
  }
  ) || [];

export const useItemHistory = () => {
  const { isLoading, error, data } = db.useQuery({
    items: {
      $: {
        order: { name: "asc" },
      },
      shopListItems: {
        $: {
          where: {
            checkedAt: { $isNull: false },
          },
          /* @ts-ignore */
          order: { checkedAt: "desc" },
        },
      },
    },
  });

  const items = mapItemsWithHistory(data).filter(
    (item) => item.history.length > 0,
  );

  return {
    items,
    loading: isLoading,
    error: error as Error | null,
  };
};

interface ItemLinks {
  id: string;
  name: string;
  nameAndUserId: string;
  shopListItems: { id: string }[];
  templateItems: { id: string }[];
}

const useItemLinks = () => {
  const { isLoading, data, error } = db.useQuery({
    items: {
      $: {
        order: { name: "asc" },
      },
      shopListItems: { $: { fields: ["id"] } },
      templateItems: { $: { fields: ["id"] } },
    },
  });

  return {
    items: (data?.items ?? []) as ItemLinks[],
    loading: isLoading,
    error: error as Error | null,
  };
};

/**
 * Renames an item. If another item already has the new name the two are merged,
 * so that their history and template entries end up together.
 */
export const useRenameItem = () => {
  const { items } = useItemLinks();
  const { id: owner } = useCurrentUser();

  return (itemId: string, newName: string) => {
    const name = normaliseItemName(newName);
    const nameAndUserId = itemKey(name, owner);
    const item = items.find(({ id }) => id === itemId);
    if (!item || !name) return;

    const sameName = items.filter(
      (other) => other.id !== itemId && normaliseItemName(other.name) === name,
    );
    const existing =
      sameName.find((other) => other.nameAndUserId === nameAndUserId) ??
      sameName[0];

    if (!existing) {
      db.transact(db.tx.items[itemId].update({ name, nameAndUserId }));
      return;
    }

    const entries = {
      shopListItems: item.shopListItems.map(({ id }) => id),
      templateItems: item.templateItems.map(({ id }) => id),
    };

    db.transact([
      db.tx.items[itemId].unlink(entries),
      db.tx.items[existing.id].update({ name, nameAndUserId }).link(entries),
    ]);
  };
};

export const useItemNames = () => {
  const { items, loading, error } = useItemLinks();

  return {
    items: items
      // Merging leaves the old item behind with no entries, as items can't be deleted
      .filter(
        ({ shopListItems, templateItems }) =>
          shopListItems.length > 0 || templateItems.length > 0,
      )
      .map(({ id, name }) => ({ id, label: name, value: name })),
    loading,
    error,
  };
};
