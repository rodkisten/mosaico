import { useState } from "react";
import {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
} from "../components/ui/combobox";
import { validRelayDestination } from "./relay-remote";

export function RelayChannelCombobox({
  channels,
  value,
  onChange,
}: {
  channels: { id: string; name: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const options = [
    { id: "", name: "Padrão do Relay" },
    ...channels.filter((channel) => channel.id),
  ];
  for (const id of [value, query.trim()]) {
    if (
      validRelayDestination(id) &&
      !options.some((option) => option.id === id)
    ) {
      options.push({ id, name: id });
    }
  }
  return (
    <Combobox
      items={options}
      value={options.find((option) => option.id === value) ?? null}
      itemToStringLabel={(option) =>
        option.name +
        (option.id && option.name !== option.id ? " · " + option.id : "")
      }
      isItemEqualToValue={(a, b) => a.id === b.id}
      onInputValueChange={setQuery}
      onValueChange={(option) => onChange(option?.id ?? "")}
    >
      <ComboboxInput placeholder="Buscar canal ou digitar ID" showClear />
      <ComboboxContent>
        <ComboboxList>
          {(option) => (
            <ComboboxItem key={option.id} value={option}>
              {option.name} {option.id !== option.name && option.id}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
