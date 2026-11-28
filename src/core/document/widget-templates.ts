import type { CustomWidgetProp, CustomWidgetDefinition } from "./custom-widgets";

/**
 * Ready-made custom widgets for common third-party packages. Installing one adds a normal custom widget to the project:
 * it can then be edited like any other (props, imports, Dart body) and placed from the widget library. The Dart bodies are
 * starting points, not full-featured players — refine them in the editor for production apps.
 */
export type WidgetTemplate = {
  id: string;
  title: string;
  description: string;
  package?: string;
  props: CustomWidgetProp[];
  imports?: string[];
  body: string;
  doc?: string;
};

export const WIDGET_TEMPLATES: readonly WidgetTemplate[] = [
  {
    id: "audio-player",
    title: "Audio player",
    description: "Play a URL with audioplayers; a button and an optional auto-play.",
    package: "audioplayers",
    imports: ["package:audioplayers/audioplayers.dart"],
    props: [
      { key: "url", label: "Audio URL", type: "string", default: "https://example.com/sound.mp3" },
      { key: "buttonLabel", label: "Button label", type: "string", default: "Play" },
      { key: "autoPlay", label: "Play on load", type: "bool" },
    ],
    doc: "Plays an audio URL with the audioplayers package.\nThe player is created on each build; for a production player, keep it in a StatefulWidget.",
    body: "final player = AudioPlayer();\nif (autoPlay) player.play(UrlSource(url));\nreturn FilledButton.icon(\n  onPressed: () => player.play(UrlSource(url)),\n  icon: const Icon(Icons.play_arrow),\n  label: Text(buttonLabel),\n);\n",
  },
  {
    id: "carousel",
    title: "Image carousel",
    description: "A swipeable carousel of image URLs with carousel_slider.",
    package: "carousel_slider",
    imports: ["package:carousel_slider/carousel_slider.dart"],
    props: [
      { key: "imageUrls", label: "Image URLs (comma-separated)", type: "string", default: "https://example.com/a.png,https://example.com/b.png" },
      { key: "height", label: "Height", type: "double", default: 180 },
      { key: "viewportFraction", label: "Viewport fraction", type: "double", default: 0.8 },
    ],
    doc: "A carousel of images. Put comma-separated URLs in imageUrls; each one is shown with Image.network.",
    body: "final urls = imageUrls.split(',').map((u) => u.trim()).where((u) => u.isNotEmpty).toList();\nreturn CarouselSlider(\n  items: [for (final url in urls) Image.network(url, fit: BoxFit.cover)],\n  options: CarouselOptions(height: height, viewportFraction: viewportFraction),\n);\n",
  },
  {
    id: "custom-bottom-bar",
    title: "Custom bottom bar",
    description: "A Material navigation bar with your own labels and a tap callback — no extra package needed.",
    props: [
      { key: "labels", label: "Labels (comma-separated)", type: "string", default: "Home,Search,Profile" },
      { key: "selectedIndex", label: "Selected index", type: "int", default: 0 },
      { key: "onTap", label: "On tap", type: "action" },
    ],
    doc: "A bottom navigation bar with your own labels. Use the onTap callback to run a flow when any item is tapped.",
    body: "final items = labels.split(',').map((l) => l.trim()).where((l) => l.isNotEmpty).toList();\nreturn NavigationBar(\n  selectedIndex: selectedIndex < items.length ? selectedIndex : 0,\n  onDestinationSelected: (_) => onTap(),\n  destinations: [for (final label in items) NavigationDestination(icon: const Icon(Icons.circle_outlined), label: label)],\n);\n",
  },
];

/** The definition fields of a template, ready for `addCustomWidget` + `updateCustomWidget`. */
export const templateDefinition = (template: WidgetTemplate): Omit<CustomWidgetDefinition, "id" | "name"> => ({
  props: structuredClone(template.props),
  body: template.body,
  ...(template.imports ? { imports: [...template.imports] } : {}),
  ...(template.doc ? { doc: template.doc } : {}),
});
