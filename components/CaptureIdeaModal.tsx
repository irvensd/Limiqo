import { useEffect, useState } from "react";
import { Text, TextInput } from "react-native";
import AreaChips from "@/components/AreaChips";
import { fieldStyles, SheetActions } from "@/components/fields";
import FormModal from "@/components/FormModal";
import { colors } from "@/constants/theme";
import type { Area, Idea } from "@/lib/data";
import { ideaQuarantineHint } from "@/lib/helpers";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";

export default function CaptureIdeaModal({
  open,
  onClose,
  idea,
  defaultArea,
  fixedArea,
  draft,
}: {
  open: boolean;
  onClose: () => void;
  defaultArea?: string;
  fixedArea?: string;
  draft?: Pick<Idea, "title" | "description">;
  idea?: Idea | null;
}) {
  const { state, dispatch } = useStore();
  const { say } = useUI();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [area, setArea] = useState<Area>("Life");
  const [needName, setNeedName] = useState(false);
  const editing = Boolean(idea);

  useEffect(() => {
    if (!open) return;
    setTitle(idea?.title ?? draft?.title ?? "");
    setDescription(idea?.description ?? draft?.description ?? "");
    setArea(idea?.area ?? fixedArea ?? defaultArea ?? "Life");
    setNeedName(false);
  }, [open, idea, defaultArea, fixedArea, draft]);

  async function submit() {
    if (!title.trim()) {
      setNeedName(true);
      return;
    }
    setNeedName(false);
    const saved = await dispatch(idea
      ? { type: "edit-idea", id: idea.id, title, description, area }
      : { type: "create-idea", title, description, area: fixedArea ?? area, createArea: Boolean(fixedArea) });
    if (!saved) return;
    say(idea ? "Saved." : "Idea saved to Idea Quarantine.");
    setTitle("");
    setDescription("");
    setArea("Life");
    onClose();
  }

  return (
    <FormModal
      open={open}
      title="Space before commitment"
      heading={editing ? "Edit idea" : "Capture idea"}
      onClose={onClose}
    >
      <Text style={fieldStyles.label}>The spark</Text>
      <TextInput
        value={title}
        onChangeText={(value) => {
          setTitle(value);
          setNeedName(false);
        }}
        placeholder="Name it. Do not build it yet."
        placeholderTextColor={colors.mutedForeground}
        style={fieldStyles.input}
      />
      {needName ? <Text style={fieldStyles.hint}>Name it first.</Text> : null}
      <Text style={fieldStyles.label}>Why it arrived</Text>
      <TextInput
        value={description}
        onChangeText={setDescription}
        placeholder="Enough to remember. Not enough to commit."
        placeholderTextColor={colors.mutedForeground}
        style={[fieldStyles.input, fieldStyles.multiline]}
        multiline
      />
      {fixedArea ? <Text style={fieldStyles.label}>Workspace · {fixedArea}</Text> : (
        <>
          <Text style={fieldStyles.label}>Area</Text>
          <AreaChips value={area} onChange={setArea} />
        </>
      )}
      {editing ? null : (
        <Text style={fieldStyles.hint}>{ideaQuarantineHint(state.user.quarantineDays)}</Text>
      )}
      <SheetActions
        confirmLabel={editing ? "Save" : "Quarantine it"}
        onCancel={onClose}
        onConfirm={submit}
      />
    </FormModal>
  );
}
