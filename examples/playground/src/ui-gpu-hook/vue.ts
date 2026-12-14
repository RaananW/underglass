/**
 * Check page for Vue's `useStrataGpu` (`ui-gpu-hook-vue.html`): a component whose computed options hold an inline `parts`
 * object, so each change of a dependency makes a new one. It mirrors `ui-gpu-hook-react.html` for
 * `tests/browser/ui-gpu-hook.test.mjs`.
 */
import "@underglass/ui/css";
import { computed, defineComponent, h, ref } from "vue";
import { mountCanvasApp, useGPUHost } from "@underglass/vue";
import { Button, useStrataGpu } from "@underglass/ui/vue";
import { hosts, inlineParts } from "./parts";

let renders = 0;
const tick = ref(0), scale = ref(1), count = ref(0);
let handle: ReturnType<typeof useStrataGpu>;

const App = defineComponent({
  setup() {
    // Reading `tick` makes every tick yield new options, as a computed over a component's state does.
    handle = useStrataGpu(useGPUHost(), computed(() => ({ poll: tick.value >= 0 ? 500 : 0, parts: inlineParts(scale.value) })));
    return () => {
      renders++;
      return h("section", { class: "ug-panel", id: "hook-panel", "data-strata-face": "raised", "data-strata-elevation": "floating", "aria-label": "Hook", style: { position: "absolute", left: "20px", top: "20px", width: "320px" } }, [
        h("p", ["Render ", h("output", { id: "tick" }, String(tick.value))]),
        h(Button, { id: "count", onClick: () => { count.value++; } }, { default: () => `Count ${count.value}` }),
      ]);
    };
  },
});

const controller = mountCanvasApp(hosts(), App);
window.strataHookProbe = { controller, handle: () => handle.value, render: () => { tick.value++; }, setScale: next => { scale.value = next; }, renders: () => renders };
void controller.enable().then(() => handle.value?.refresh());
