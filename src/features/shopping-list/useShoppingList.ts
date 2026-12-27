import { db, id, lookup, UpdateParams, AppSchema } from "@/lib/db";
import { itemKey, normaliseItemName } from "@/lib/itemName";

export interface ShoppingListItem {
  id: string;
  itemId: string;
  name: string;
  quantity: number;
  sortOrder: number;
  checkedAt?: Date | null;
}

interface MappedShoppingList {
  uncheckedItems: ShoppingListItem[];
  checkedItems: ShoppingListItem[];
}

const mapShoppingList = (data: any): MappedShoppingList => {
  const allItems =
    data?.shopListItems.map((item: any) => ({
      id: item.id,
      itemId: item?.item?.id,
      name: item?.item?.name,
      quantity: item?.quantity,
      sortOrder: item?.sortOrder,
      checkedAt: item?.checkedAt ? new Date(item.checkedAt) : null,
    })) || [];

  const uncheckedItems = allItems.filter(
    (item: ShoppingListItem) => !item.checkedAt,
  );
  const checkedItems = allItems.filter(
    (item: ShoppingListItem) => item.checkedAt,
  );

  return {
    uncheckedItems,
    checkedItems,
  };
};

export const useShoppingList = () => {
  const { isLoading, error, data } = db.useQuery({
    shopListItems: {
      $: {
        where: {
          deletedAt: { $isNull: true },
        },
        order: { sortOrder: "asc" },
      },
      item: {},
    },
  });

  return {
    shoppingList: mapShoppingList(data),
    loading: isLoading,
    error: error as Error | null,
  };
};

export const useCreateShoppingListItem = () => {
  const {
    shoppingList: { checkedItems, uncheckedItems },
  } = useShoppingList();

  return (enteredName: string, owner: string, quantity?: number) => {
    const name = normaliseItemName(enteredName);
    const allItems = [...checkedItems, ...uncheckedItems];
    const nextSortOrder =
      Math.max(...allItems.map((item) => item.sortOrder), 0) + 1;

    const shopListItemId = id();

    db.transact([
      db.tx.items[lookup("nameAndUserId", itemKey(name, owner))]
        .update({ name, createdAt: new Date() })
        .link({ shopListItems: [shopListItemId] })
        .link({ owner }),
      db.tx.shopListItems[shopListItemId]
        .update({
          sortOrder: nextSortOrder,
          quantity: quantity || 1,
          createdAt: new Date(),
        })
        .link({ owner }),
    ]);
  };
};

const updateShopListItemProperty =
  (updateObj: UpdateParams<AppSchema, "shopListItems">) => (itemId: string) => {
    db.transact([
      db.tx.shopListItems[lookup("id", itemId)].update(updateObj, {
        upsert: false,
      }),
    ]);
  };

export const useCheckShoppingListItem = () => (itemId: string) => {
  updateShopListItemProperty({ checkedAt: new Date() })(itemId);
};

export const useUncheckShoppingListItem = () =>
  updateShopListItemProperty({ checkedAt: null });

export const useDeleteShoppingListItem = () => (itemId: string) => {
  updateShopListItemProperty({ deletedAt: new Date() })(itemId);
};

export const useUpdateShoppingListOrder =
  () => (itemId: string, newSortOrder: number) => {
    updateShopListItemProperty({ sortOrder: newSortOrder })(itemId);
  };

export const useUpdateShoppingListItemQuantity =
  () => (itemId: string, quantity: number) => {
    updateShopListItemProperty({ quantity })(itemId);
  };

export const useInsertAllItemsFromTemplate =
  () =>
  (
    owner: string,
    items: { itemId: string; quantity: number }[],
    startingSortOrder: number,
  ) =>
    db.transact([
      ...items.map(({ itemId, quantity }, i) => {
        const shopListItemId = id();
        return db.tx.shopListItems[shopListItemId]
          .update({
            sortOrder: startingSortOrder + i,
            quantity,
            createdAt: new Date(),
          })
          .link({ item: itemId })
          .link({ owner });
      }),
    ]);

export const useDeleteShoppingListItems = () => (itemIds: string[]) => {
  db.transact([
    ...itemIds.map((itemId) =>
      db.tx.shopListItems[lookup("id", itemId)].update({
        deletedAt: new Date(),
      }),
    ),
  ]);
};
