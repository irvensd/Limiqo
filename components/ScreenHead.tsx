import { Link, type Href } from "expo-router";
import { ArrowLeft } from "phosphor-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import StorageNotice from "@/components/StorageNotice";
import SettingsButton from "@/components/SettingsButton";
import { colors } from "@/constants/theme";
import { Kicker } from "@/components/Type";

export default function ScreenHead({ kicker, parent }: { kicker: string; parent?: Href }) {
  return (
    <View style={styles.block}>
      <View style={styles.top}>
        {parent ? (
          <Link href={parent} asChild>
            <Pressable style={styles.parent}>
              <ArrowLeft size={15} color={colors.mutedForeground} />
              <Kicker style={styles.kicker}>{kicker}</Kicker>
            </Pressable>
          </Link>
        ) : <Kicker style={styles.kicker}>{kicker}</Kicker>}
        <SettingsButton />
      </View>
      <StorageNotice />
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    marginBottom: 16,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  parent: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  kicker: {
    flex: 1,
    marginBottom: 0,
    marginRight: 12,
  },
});
