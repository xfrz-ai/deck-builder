import { Suspense } from "react";

import { SlideRenderView } from "@/components/render/slide-render-view";

// One slide at 1920×1080 with nothing around it, for the deck service's
// renderer to take a picture of. See components/render/slide-render-view.tsx.
export default function RenderPage() {
  return (
    <Suspense fallback={null}>
      <SlideRenderView />
    </Suspense>
  );
}
