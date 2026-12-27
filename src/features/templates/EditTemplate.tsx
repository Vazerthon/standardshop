import { Box, Container, Flex, Text } from "@chakra-ui/react";
import SharedItemList from "../components/SharedItemList";
import { useParams } from "react-router-dom";
import {
  useCreateTemplateItem,
  useDeleteTemplateItem,
  useTemplate,
  useUpdateTemplateItemQuantity,
  useUpdateTemplateListOrder,
} from "./useTemplates";
import { useItemNames } from "../history/useItems";

const InvalidTemplate: React.FC = () => {
  return (
    <Flex alignItems="center" justifyContent="center" minH="100vh">
      <Box
        maxW="md"
        w="full"
        p={8}
        bg="surface.primary"
        borderRadius="2xl"
        boxShadow="neuomorphicLarge"
      >
        <Box p={4} borderRadius="xl" boxShadow="neuomorphicInset">
          <Text fontSize="sm" color="text.secondary">
            Invalid template ID
          </Text>
        </Box>
      </Box>
    </Flex>
  );
};

const TemplateEditor: React.FC<{ templateId: string }> = ({ templateId }) => {
  const { template, loading, error } = useTemplate(templateId);
  const { items: autocompleteItems } = useItemNames();
  const createTemplateItem = useCreateTemplateItem(templateId);
  const updateTemplateItemQuantity = useUpdateTemplateItemQuantity();
  const deleteTemplateItem = useDeleteTemplateItem();
  const updateTemplateListOrder = useUpdateTemplateListOrder();

  if ((!template && !loading) || error) {
    return <InvalidTemplate />;
  }

  return (
    <Container p={2}>
      <Text mb={4} mt={2} color="text.primary" fontWeight={"bold"}>
        {template?.name} template
      </Text>
      <SharedItemList
        uncheckedItems={template?.items || []}
        loading={loading}
        error={error}
        onUpdateQuantity={updateTemplateItemQuantity}
        onDeleteItem={deleteTemplateItem}
        onAddItem={createTemplateItem}
        updateOrder={updateTemplateListOrder}
        autocompleteItems={autocompleteItems}
        allowQuantityChange
        allowReordering
        allowDeleteItems
      />
    </Container>
  );
};

const EditTemplate: React.FC = () => {
  const { templateId } = useParams<{ templateId: string }>();

  if (!templateId) {
    return <InvalidTemplate />;
  }

  return <TemplateEditor key={templateId} templateId={templateId} />;
};

export default EditTemplate;
