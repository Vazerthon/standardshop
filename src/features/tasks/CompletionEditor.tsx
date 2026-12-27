import { useState } from "react";
import { formatDate, isValid, parseISO } from "date-fns";
import { Container } from "@chakra-ui/react";
import {
  useDeleteTaskCompletion,
  useUpdateTaskCompletion,
  type TaskCompletion,
} from "./useTasks";
import { transitions } from "@/theme";
import NeuomorphicInput from "../components/NeuomorphicInput";
import NeuomorphicButton from "../components/NeuomorphicButton";
import Icons from "../components/Icons";

type CompletionEditorProps = {
  completion: TaskCompletion;
};

const formatDateForInput = (date: Date) => {
  return formatDate(date, "yyyy-MM-dd");
};

const CompletionEditor: React.FC<CompletionEditorProps> = ({ completion }) => {
  const deleteTaskCompletion = useDeleteTaskCompletion();
  const updateTaskCompletion = useUpdateTaskCompletion();

  const savedDate = formatDateForInput(completion.completedAt);
  // Kept as the input's own text, as it is empty while cleared or part-typed
  const [date, setDate] = useState(savedDate);
  const [note, setNote] = useState(completion.note);

  const enteredDate = parseISO(date);
  const canSave = isValid(enteredDate) && enteredDate <= new Date();

  const handleSave = () => {
    if (!canSave) return;
    updateTaskCompletion({
      id: completion.id,
      // Keep the original time of day unless the date was changed
      completedAt: date === savedDate ? completion.completedAt : enteredDate,
      note,
    });
  };

  return (
    <Container
      bg="surface.primary"
      boxShadow="neuomorphic"
      _hover={{
        boxShadow: "neuomorphicHover",
        transform: "translateY(-2px)",
      }}
      transition={transitions.default}
      borderRadius="md"
      color="text.primary"
      display="flex"
      alignItems="center"
      gap={2}
      p={0}
      py={2}
    >
      <NeuomorphicInput
        type="date"
        aria-label="Date completed"
        value={date}
        max={formatDateForInput(new Date())}
        onChange={(e) => setDate(e.target.value)}
      />
      <NeuomorphicInput
        placeholder="Note"
        aria-label="Note"
        value={note || ""}
        onChange={(e) => setNote(e.target.value)}
      />
      <NeuomorphicButton
        aria-label="Save completion"
        variant="circular-raised"
        disabled={!canSave}
        onClick={handleSave}
      >
        <Icons.Check />
      </NeuomorphicButton>
      <NeuomorphicButton
        aria-label="Delete completion"
        variant="circular-raised"
        onClick={() => deleteTaskCompletion(completion.id)}
      >
        <Icons.Trash />
      </NeuomorphicButton>
    </Container>
  );
};

export default CompletionEditor;
