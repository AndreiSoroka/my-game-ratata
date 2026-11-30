import { type Locator, type Page, test } from '@playwright/test'

import { approachGiftPartner, joinSocial, socialExpect, socialMenu } from './social-helpers'

const expect = socialExpect
test.use({ trace: 'retain-on-failure' })

for (const viewport of [
    { width: 1280, height: 800, name: 'desktop' },
    { width: 390, height: 844, name: 'mobile' },
]) {
    test(`cancels, declines and accepts party invitations from their cards (${viewport.name})`, async ({
        browser,
    }, info) => {
        test.setTimeout(viewport.name === 'desktop' ? 150_000 : 120_000)
        const context = await browser.newContext({
            viewport: { width: viewport.width, height: viewport.height },
        })
        try {
            const leader = await context.newPage()
            const guest = await context.newPage()
            const leaderName = `p-a-${viewport.name}-${String(info.repeatEachIndex)}`
            const guestName = `p-b-${viewport.name}-${String(info.repeatEachIndex)}`
            const leaderId = await joinSocial(leader, leaderName)
            const guestId = await joinSocial(guest, guestName)
            await Promise.all(
                [leader, guest].map((page) =>
                    page.addStyleTag({ content: '.test-panel { display: none !important }' })
                )
            )
            await approachGiftPartner(leader, guest, false)

            const outgoing = leader.getByRole('region', { name: 'Приглашение отправлено' })
            const incoming = guest.getByRole('region', { name: 'Приглашение в отряд' })
            async function invite() {
                await socialMenu(leader, guestId, /^Пригласить в отряд:/)
                await Promise.all([
                    expect(outgoing.getByRole('status')).toHaveText(
                        `Ожидаем ответа от «${guestName}» на приглашение в отряд.`
                    ),
                    expect(incoming.getByRole('status')).toHaveText(
                        `${leaderName} приглашает вас в отряд.`
                    ),
                ])
            }

            async function expectClosed() {
                await Promise.all([
                    expect(outgoing).toHaveCount(0),
                    expect(incoming).toHaveCount(0),
                ])
            }

            await invite()
            await Promise.all([
                assertInvitationLayout(leader, outgoing),
                assertInvitationLayout(guest, incoming),
            ])
            await outgoing
                .getByRole('button', { name: 'Отменить приглашение', exact: true })
                .click()
            await expectClosed()

            await invite()
            await incoming.getByRole('button', { name: 'Отклонить', exact: true }).click()
            await expectClosed()

            await invite()
            await incoming.getByRole('button', { name: 'Принять приглашение', exact: true }).click()
            await expectClosed()
            async function expectParty(page: Page, partnerName: string) {
                await expect
                    .poll(() =>
                        page.evaluate(() => {
                            const party = window.__ratataTest!.getState().snapshot?.party
                            return {
                                leaderId: party?.leaderId,
                                members: party?.members.map((member) => member.id).sort(),
                            }
                        })
                    )
                    .toEqual({ leaderId, members: [leaderId, guestId].sort() })
                await expect(
                    page.getByLabel('Мой отряд').getByRole('button', { name: partnerName })
                ).toBeVisible()
            }
            await Promise.all([expectParty(leader, guestName), expectParty(guest, leaderName)])
        } finally {
            await context.close()
        }
    })
}

async function assertInvitationLayout(page: Page, card: Locator) {
    const width = page.viewportSize()!.width
    await expect(card).toBeInViewport({ ratio: 1 })
    const bounds = (await card.boundingBox())!
    expect(bounds.x + bounds.width / 2).toBeCloseTo(width / 2, 0)

    if (width > 740) {
        expect(bounds.y).toBeCloseTo(14, 0)
        return
    }

    const hud = page.locator('.game-player-status')
    await expect
        .poll(async () => {
            const [invitation, status] = await Promise.all([card.boundingBox(), hud.boundingBox()])
            return invitation!.y - status!.y - status!.height
        })
        .toBeGreaterThanOrEqual(0)
}
