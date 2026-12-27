import { Accordion, Container, Text, Flex, Show, For } from "@chakra-ui/react";
import { useItemHistory, useRenameItem } from "./useItems";
import LoadingSpinner from "../components/LoadingSpinner";
import ErrorBox from "../components/ErrorBox";
import { useEffect } from "react";
import { useSetExtraContentRenderFunction } from "../app/useMenuBarStore";
import ItemEditor from "./ItemEditor";
import { pluralise } from "@/lib/pluralise";

const History: React.FC = () => {
  const { items, loading, error } = useItemHistory();
  const renameItem = useRenameItem();
  const setExtraContentRenderFunction = useSetExtraContentRenderFunction();

  useEffect(() => {
    setExtraContentRenderFunction(() => (
      <Flex
        color="text.primary"
        gap={4}
        align="center"
        justify="space-between"
        w="100%"
      >
        <Text as="h1" color="text.primary">
          Purchase History
        </Text>
      </Flex>
    ));
    return () => setExtraContentRenderFunction(undefined);
  }, [setExtraContentRenderFunction]);

  return (
    <Show when={!loading} fallback={<LoadingSpinner />}>
      <Container p={2}>
        <Show when={error?.message}>
          <ErrorBox error={error as Error} />
        </Show>
        <Show
          when={items.length}
          fallback={
            <Text mt={4} color="text.primary">
              Nothing bought yet. Items appear here once you tick them off your
              shopping list.
            </Text>
          }
        >
          <Accordion.Root color="text.secondary" collapsible>
            <For each={items}>
              {(item) => (
                <Accordion.Item key={item.id} value={item.name}>
                  <Accordion.ItemTrigger>
                    <Accordion.ItemIndicator />
                    <Text>
                      {item.name} -{" "}
                      <Text as="span" fontSize="sm">
                        bought {pluralise(item.history.length, "time")}, most
                        recently{" "}
                        {item.distanceSinceLastPurchase}
                      </Text>
                    </Text>
                  </Accordion.ItemTrigger>
                  <Accordion.ItemContent>
                    <Accordion.ItemBody>
                      {item.typicalPurchaseInterval ? (
                        <Text mb={2} color="text.primary">
                          Typically bought every:{" "}
                          {pluralise(item.typicalPurchaseInterval, "day")}
                        </Text>
                      ) : null}
                      <Text mb={2} color="text.primary">
                        Typical quantity: {item.typicalQuantity || "N/A"}
                      </Text>
                      <ItemEditor
                        key={item.name}
                        item={item}
                        onRename={renameItem}
                      />
                    </Accordion.ItemBody>
                  </Accordion.ItemContent>
                </Accordion.Item>
              )}
            </For>
          </Accordion.Root>
        </Show>
      </Container>
    </Show>
  );
};

export default History;
