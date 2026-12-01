import { Text, TextInput } from "react-native";
import { fieldStyles } from "@/components/fields";

export default function MoneyInput({ label, value, onChange, signed = false }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  signed?: boolean;
}) {
  return (
    <>
      <Text style={fieldStyles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange}
        inputMode={signed ? "text" : "decimal"} autoCorrect={false}
        placeholder="0.00" maxLength={signed ? 18 : 17} style={fieldStyles.input} />
    </>
  );
}
