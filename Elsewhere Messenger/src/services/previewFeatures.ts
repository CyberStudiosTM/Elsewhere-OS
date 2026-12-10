// Studio tools are available only in the local development build.
export function useStudioPreview() {
  return import.meta.env.DEV
}
