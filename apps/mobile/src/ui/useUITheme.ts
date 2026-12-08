import { useChatTheme } from "./useChatTheme";
import type { ChatTheme } from "./chatTheme";

/**
 * The app-wide palette for the current system appearance — the same Merge teal
 * source the chat screen uses (chatTheme.ts); kept as a name for the non-chat
 * screens.
 *
 * expo/ui native components on Android render with Compose's default *light*
 * scheme and do not follow the system, so light/dark is driven explicitly
 * from JS.
 */
export function useUITheme(): ChatTheme {
  return useChatTheme();
}
