/**
 * The IFrame API's ready callback is a global the published @types/youtube
 * package does not declare on Window.
 */
declare global {
  interface Window {
    onYouTubeIframeAPIReady?: () => void;
  }
}

export {};
