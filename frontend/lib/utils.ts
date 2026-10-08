/**
 * Utility helper to join class names safely without requiring external dependencies.
 */
export function cn(...inputs: (string | boolean | undefined | null | { [key: string]: boolean | undefined | null })[]): string {
  const classes: string[] = [];

  for (const input of inputs) {
    if (!input) continue;

    if (typeof input === 'string') {
      classes.push(input);
    } else if (typeof input === 'object' && !Array.isArray(input)) {
      for (const [key, value] of Object.entries(input)) {
        if (value) {
          classes.push(key);
        }
      }
    }
  }

  return classes.join(' ').trim();
}
