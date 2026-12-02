"use client";

import { Component, GitBranch, Globe, Image as ImageIcon, Palette, Shapes, Smartphone, MonitorSmartphone, Variable, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Panel, PanelGroup, PanelResizeHandle, type ImperativePanelHandle } from "react-resizable-panels";
import { Canvas } from "@/features/canvas/Canvas";
import { AssetsPanel } from "@/features/assets/AssetsPanel";
import { LocalizationPanel } from "@/features/localization/LocalizationPanel";
import { MobilePanel } from "@/features/mobile/MobilePanel";
import { PushDialog } from "@/features/push/PushDialog";
import { CollabDialog } from "@/features/collab/CollabDialog";
import { ComponentsPanel } from "@/features/components/ComponentsPanel";
import { BottomPanel } from "@/features/code/CodePanel";
import { InspectorPanel } from "@/features/inspector/InspectorPanel";
import { bootstrapEditor } from "@/features/projects/project-actions";
import { startAutosave } from "@/features/projects/autosave";
import { ProjectsDialog } from "@/features/projects/ProjectsDialog";
import { EditorDndProvider } from "@/features/widget-library/DndProvider";
import { WidgetLibrary } from "@/features/widget-library/WidgetLibrary";
import { WidgetTree } from "@/features/widget-tree/WidgetTree";
import { EditorErrorBoundary, PanelHeader } from "@/shared/ui";
import { AiDialog } from "@/features/ai/AiDialog";
import { NoticeToast } from "./NoticeToast";
import { FlowsPanel } from "./FlowsPanel";
import { ScreensPanel } from "./ScreensPanel";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { StatePanel } from "./StatePanel";
import { ThemePanel } from "./ThemePanel";
import { Toolbar } from "./Toolbar";
import { useEditorStore, type LeftTab } from "./store";
import { useEditorShortcuts } from "./useEditorShortcuts";

const TABS: { id: LeftTab; label: string; icon: LucideIcon }[] = [
  { id: "widgets", label: "Widgets", icon: Shapes },
  { id: "screens", label: "Screens", icon: Smartphone },
  { id: "theme", label: "Theme", icon: Palette },
  { id: "logic", label: "Logic", icon: Variable },
  { id: "flows", label: "Flows", icon: GitBranch },
  { id: "assets", label: "Assets", icon: ImageIcon },
  { id: "components", label: "Components", icon: Component },
  { id: "l10n", label: "Localization", icon: Globe },
  { id: "mobile", label: "Mobile app", icon: MonitorSmartphone },
];

let bootstrapPromise: Promise<void> | null = null;

function LeftDock() {
  const tab = useEditorStore((s) => s.leftTab);
  const setTab = useEditorStore((s) => s.setLeftTab);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const target = TABS[(next + TABS.length) % TABS.length];
    setTab(target.id);
    requestAnimationFrame(() => document.getElementById(`tab-${target.id}`)?.focus());
  };

  return (
    <div className="flex h-full flex-col bg-[var(--studio-panel)]">
      <div role="tablist" aria-label="Left dock" className="flex shrink-0 border-b border-[var(--studio-border)]" onKeyDown={onKeyDown}>
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            id={`tab-${id}`}
            role="tab"
            type="button"
            aria-selected={tab === id}
            aria-controls="left-dock-panel"
            tabIndex={tab === id ? 0 : -1}
            aria-label={label}
            title={label}
            className="relative grid h-10 flex-1 place-items-center text-[var(--studio-muted)] hover:text-[var(--studio-text)]"
            style={tab === id ? { color: "var(--studio-accent)", boxShadow: "inset 0 -2px var(--studio-accent)" } : undefined}
            onClick={() => setTab(id)}
          >
            <Icon size={16} aria-hidden />
          </button>
        ))}
      </div>
      <div id="left-dock-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-h-0 flex-1">
        {tab === "widgets" && (
          <div className="flex h-full flex-col">
            <PanelHeader title="Widgets" />
            <div className="min-h-0 flex-1">
              <WidgetLibrary />
            </div>
          </div>
        )}
        {tab === "screens" && <ScreensPanel />}
        {tab === "theme" && <ThemePanel />}
        {tab === "logic" && <StatePanel />}
        {tab === "flows" && <FlowsPanel />}
        {tab === "assets" && <AssetsPanel />}
        {tab === "l10n" && <LocalizationPanel />}
        {tab === "mobile" && <MobilePanel />}
        {tab === "components" && <ComponentsPanel />}
      </div>
    </div>
  );
}

export function EditorShell() {
  return <EditorErrorBoundary><EditorShellInner /></EditorErrorBoundary>;
}

function EditorShellInner() {
  const ready = useEditorStore((s) => s.ready);
  const bottomOpen = useEditorStore((s) => s.bottomOpen);
  const setBottomOpen = useEditorStore((s) => s.setBottomOpen);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [pushOpen, setPushOpen] = useState(false);
  const [collabOpen, setCollabOpen] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const leftRef = useRef<ImperativePanelHandle>(null);
  const rightRef = useRef<ImperativePanelHandle>(null);
  const bottomRef = useRef<ImperativePanelHandle>(null);

  useEditorShortcuts();

  useEffect(() => {
    bootstrapPromise ??= bootstrapEditor();
    return startAutosave();
  }, []);

  /* Narrow desktops: start with side panels collapsed so the canvas stays usable. */
  useEffect(() => {
    if (!ready) return;
    const w = window.innerWidth;
    if (w < 1100) rightRef.current?.collapse();
    if (w < 900) leftRef.current?.collapse();
  }, [ready]);

  useEffect(() => {
    const p = bottomRef.current;
    if (!p) return;
    if (bottomOpen && p.isCollapsed()) p.expand();
    if (!bottomOpen && !p.isCollapsed()) p.collapse();
  }, [bottomOpen, ready]);

  const toggle = useCallback((ref: React.RefObject<ImperativePanelHandle | null>) => {
    const p = ref.current;
    if (!p) return;
    if (p.isCollapsed()) p.expand();
    else p.collapse();
  }, []);

  if (!ready) {
    return (
      <div className="grid h-dvh place-items-center text-xs text-[var(--studio-muted)]" role="status">
        Loading project…
      </div>
    );
  }

  return (
    <EditorDndProvider>
      <div className="flex h-dvh flex-col">
        <Toolbar
          onOpenProjects={() => setProjectsOpen(true)}
          onOpenAi={() => setAiOpen(true)}
          onOpenPush={() => setPushOpen(true)}
          onOpenCollab={() => setCollabOpen(true)}
          panels={{ left: leftOpen, right: rightOpen, toggleLeft: () => toggle(leftRef), toggleRight: () => toggle(rightRef) }}
        />
        <div className="min-h-0 flex-1">
          <PanelGroup direction="horizontal">
            <Panel ref={leftRef} id="left" order={1} defaultSize={20} minSize={15} maxSize={32} collapsible collapsedSize={0} onCollapse={() => setLeftOpen(false)} onExpand={() => setLeftOpen(true)}>
              <aside aria-label="Library" className="h-full min-w-[220px] overflow-hidden">
                <LeftDock />
              </aside>
            </Panel>
            <PanelResizeHandle className="studio-resize-handle" aria-label="Resize left panel" />
            <Panel id="center" order={2} minSize={30}>
              <PanelGroup direction="vertical">
                <Panel id="canvas" order={1} minSize={25}>
                  <main aria-label="Canvas" className="h-full">
                    <Canvas />
                  </main>
                </Panel>
                <PanelResizeHandle className="studio-resize-handle" aria-label="Resize code panel" />
                <Panel ref={bottomRef} id="bottom" order={2} defaultSize={0} collapsedSize={0} minSize={12} maxSize={70} collapsible onCollapse={() => setBottomOpen(false)} onExpand={() => setBottomOpen(true)}>
                  <section aria-label="Code and diagnostics" className="h-full">
                    {bottomOpen && <BottomPanel />}
                  </section>
                </Panel>
              </PanelGroup>
            </Panel>
            <PanelResizeHandle className="studio-resize-handle" aria-label="Resize inspector" />
            <Panel ref={rightRef} id="right" order={3} defaultSize={24} minSize={18} maxSize={40} collapsible collapsedSize={0} onCollapse={() => setRightOpen(false)} onExpand={() => setRightOpen(true)}>
              <aside aria-label="Layers and inspector" className="h-full min-w-[260px] overflow-hidden bg-[var(--studio-panel)]">
                {/* Layers sit above the inspector so widgets can be dragged from the library straight onto a layer row. */}
                <PanelGroup direction="vertical">
                  <Panel id="layers" order={1} defaultSize={38} minSize={15}>
                    <section aria-label="Layers" className="flex h-full flex-col">
                      <PanelHeader title="Layers" />
                      <div className="min-h-0 flex-1">
                        <WidgetTree />
                      </div>
                    </section>
                  </Panel>
                  <PanelResizeHandle className="studio-resize-handle" aria-label="Resize layers" />
                  <Panel id="inspector" order={2} defaultSize={62} minSize={20}>
                    <section aria-label="Inspector" className="h-full">
                      <InspectorPanel />
                    </section>
                  </Panel>
                </PanelGroup>
              </aside>
            </Panel>
          </PanelGroup>
        </div>
      </div>
      <ProjectsDialog open={projectsOpen} onClose={() => setProjectsOpen(false)} />
      <ShortcutsDialog />
      <AiDialog open={aiOpen} onClose={() => setAiOpen(false)} />
      <PushDialog open={pushOpen} onClose={() => setPushOpen(false)} />
      <CollabDialog open={collabOpen} onClose={() => setCollabOpen(false)} />
      <NoticeToast />
    </EditorDndProvider>
  );
}
