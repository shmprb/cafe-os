import { DateInput } from "@astryxdesign/core/DateInput";
import { Grid } from "@astryxdesign/core/Grid";
import { TextInput } from "@astryxdesign/core/TextInput";
import { limit } from "@/lib/validation/typed";

type IsoDate = NonNullable<React.ComponentProps<typeof DateInput>["value"]>;

/** The details of a POS receipt. Kept out of the shared pieces because the date field brings a whole calendar with it. */
export function ReceiptFields({ daily, date, receipt, series, onDate, onReceipt, onSeries, disabled }: {
  daily: boolean; date: string; receipt: string; series: string; onDate: (value: string) => void;
  onReceipt: (value: string) => void; onSeries: (value: string) => void; disabled?: boolean;
}) {
  return (
    <Grid columns={{ minWidth: 180 }} gap={4}>
      <TextInput label="POS receipt number" isRequired value={receipt} hasSpellCheck={false} autoComplete="off" onChange={(value) => onReceipt(limit(value, 64))} isDisabled={disabled} />
      {daily && <>
        <DateInput label="Business date (IST)" isRequired value={(date || undefined) as IsoDate | undefined} onChange={(value) => onDate(value ?? "")} isDisabled={disabled} />
        <TextInput label="Receipt series" isRequired value={series} description="Letters, digits, hyphens or underscores" placeholder="TILL1" autoCapitalize="characters" hasSpellCheck={false} autoComplete="off" onChange={(value) => onSeries(limit(value.toUpperCase(), 20))} isDisabled={disabled} />
      </>}
    </Grid>
  );
}
