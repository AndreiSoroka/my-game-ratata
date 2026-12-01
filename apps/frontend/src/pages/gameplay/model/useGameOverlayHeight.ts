import { onBeforeUnmount, onMounted, type Ref } from 'vue'

/** Share an overlay's actual height with the game screen's layout. */
export function useGameOverlayHeight(
    element: Ref<HTMLElement | undefined>,
    property: `--${string}`
): void {
    let screen: HTMLElement | null | undefined
    let observer: ResizeObserver | undefined
    onMounted(() => {
        const overlay = element.value
        screen = overlay?.closest<HTMLElement>('.game-screen')
        if (!overlay || !screen) return
        const publish = () => screen?.style.setProperty(property, `${overlay.offsetHeight}px`)
        publish()
        if (typeof ResizeObserver === 'undefined') return
        observer = new ResizeObserver(publish)
        observer.observe(overlay)
    })
    onBeforeUnmount(() => {
        observer?.disconnect()
        screen?.style.removeProperty(property)
    })
}
