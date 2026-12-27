import { HStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";

// The circumflex over the î, drawn as a serving dome.
export function Dome({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
      <circle cx="16" cy="6.5" r="3" />
      <path d="M3 23a13 13 0 0 1 26 0Z" />
      <rect x="1" y="25" width="30" height="3" rx="1.5" />
    </svg>
  );
}

export function Brand() {
  return <HStack as="span" gap={2} vAlign="center"><Dome /><Text type="large" weight="semibold">Maître</Text></HStack>;
}
