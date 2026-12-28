// Reserved exact text payload for Chat73's built-in stickers.
// Keep the smallest possible allow-list: user text never becomes asset paths or markup.
export const STICKERS = [
  { id: "happy", label: "Happy" },
  { id: "love", label: "Love" },
  { id: "laugh", label: "Laughing" },
  { id: "cool", label: "Cool" },
  { id: "wow", label: "Surprised" },
  { id: "sad", label: "Sad" },
  { id: "party", label: "Celebration" },
  { id: "sleep", label: "Sleepy" },
] as const;

export type StickerId = (typeof STICKERS)[number]["id"];

export function stickerMessage(id: StickerId): string {
  return `:chat73-sticker:${id}:`;
}

export function stickerId(body: string | null | undefined): StickerId | null {
  return STICKERS.find(({ id }) => body === stickerMessage(id))?.id ?? null;
}
