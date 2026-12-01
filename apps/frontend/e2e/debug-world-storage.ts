import assert from 'node:assert/strict'

import { expect, type Page } from '@playwright/test'

import { closeDungeonContainer, openDungeonContainer } from './dungeon-navigation'
import { joinSocial } from './social-helpers'
import { walkTo } from './world-navigation'

export async function exerciseDebugStorage(page: Page): Promise<number | undefined> {
    await joinSocial(page, 'debug-storage-tester')
    const chestId = 'debug:storage:jar'
    await walkTo(page, { x: 88, y: 472 }, 3)
    await expect
        .poll(() =>
            page.evaluate(
                (id) =>
                    window
                        .__ratataTest!.getState()
                        .snapshot?.chests.find((chest) => chest.id === id),
                chestId
            )
        )
        .toMatchObject({ kind: 'jar', itemCount: 3 })
    const opened = await openDungeonContainer(page, chestId)
    expect(opened).toMatchObject({ kind: 'jar', capacity: 4 })
    expect(opened.items).toHaveLength(3)
    const grain = opened.items.find(({ itemId }) => itemId === 'grain')
    assert(grain !== undefined)

    const panel = page.getByRole('dialog', { name: 'Рюкзак и кувшин' })
    await expect(panel.getByRole('heading', { name: 'Кувшин 3 / 4' })).toBeVisible()
    await panel.locator(`[data-dialog-action="chest:${grain.instanceId}"]`).click()
    await expect(panel.getByRole('heading', { name: 'Кувшин 2 / 4' })).toBeVisible()
    await panel.locator(`[data-dialog-action="bag:${grain.instanceId}"]`).click()
    await expect(panel.getByRole('heading', { name: 'Кувшин 3 / 4' })).toBeVisible()
    await closeDungeonContainer(page, chestId)
    return page.evaluate(
        (id) =>
            window.__ratataTest!.getState().snapshot?.chests.find((chest) => chest.id === id)
                ?.itemCount,
        chestId
    )
}
