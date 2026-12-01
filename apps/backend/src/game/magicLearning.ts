import {
    authoredMessage,
    authoredPhrase,
    authoredRussian,
    canLearnDiscipline,
    type ConstellationId,
    type DeityId,
    type GameEventPayload,
    isPrayerAbility,
    type LearnAbilityId,
    MASTERY_REWARDS,
    PRAYER_SCHOOL_DEFINITIONS,
    prayerAbilityForDeity,
} from '@my-game-ratata/contracts'

import { type AbilityContext, authoredAbilityNotice } from './abilityContext'
import { knowsAbility } from './abilityState'
import type { GameCharacter } from './character'
import { hasAttackRelationship } from './combatTargets'
import {
    finishConstellationAction,
    syncAbilityConstellations,
} from './constellations'
import { deityDefinitions } from './deities'
import { resetMartyrStreak } from './martyr'
import { distance } from './math'
import {
    awardMasteries,
    canPerformSkillAction,
    captureMasteryFactors,
} from './skillProgression'
import { parkCart } from './worldCart'

export function canInteractWith(
    actor: GameCharacter,
    target: GameCharacter | undefined,
    now: number
): target is GameCharacter {
    return (
        canPerformSkillAction(actor, now) &&
        target !== undefined &&
        target.alive &&
        actor.id !== target.id &&
        !target.tags.has('offline') &&
        target.locationId === actor.locationId &&
        target.faction === actor.faction &&
        !hasAttackRelationship(actor, target, now) &&
        !hasAttackRelationship(target, actor, now) &&
        distance(actor.position, target.position) <= 64
    )
}

export function learnFireball(
    actor: GameCharacter,
    scholar: GameCharacter | undefined,
    now: number
): GameEventPayload[] {
    if (
        !canInteractWith(actor, scholar, now) ||
        !scholar.tags.has('scholar') ||
        actor.abilities.known.has('fireball') ||
        actor.progression.masteries.magic.level < 3
    ) {
        return []
    }
    if (!canLearnDiscipline(actor.abilities.known, 'magic')) {
        return authoredAbilityNotice(actor, 'learning.disciplineConflict')
    }
    const factors = captureMasteryFactors(scholar)
    parkCart(actor)
    resetMartyrStreak(actor)
    actor.abilities.known.add('fireball')
    syncAbilityConstellations(actor)
    return [
        {
            actorId: actor.id,
            targetId: scholar.id,
            kind: 'notice',
            ...authoredPhrase('learning.fireboltLearned'),
        },
        ...finishConstellationAction(actor, {
            constellationIds: ['magic'],
            now,
        }),
        ...awardMasteries(
            scholar,
            [
                {
                    constellationId: 'magic',
                    experience: MASTERY_REWARDS.magicTeaching,
                },
            ],
            { now, factors, evidence: ['arcana'] }
        ),
    ]
}

export function studyMagic(
    actor: GameCharacter,
    scholar: GameCharacter | undefined,
    now: number
): GameEventPayload[] {
    if (
        !canInteractWith(actor, scholar, now) ||
        !scholar.tags.has('scholar') ||
        actor.progression.magicChaptersRead >= 3
    ) {
        return []
    }
    if (!canLearnDiscipline(actor.abilities.known, 'magic')) {
        return authoredAbilityNotice(actor, 'learning.disciplineConflict')
    }
    const factors = captureMasteryFactors(actor)
    parkCart(actor)
    resetMartyrStreak(actor)
    actor.progression.magicChaptersRead += 1
    return [
        {
            actorId: actor.id,
            targetId: scholar.id,
            kind: 'notice',
            ...authoredPhrase('learning.chapterRead', {
                chapter: actor.progression.magicChaptersRead,
            }),
        },
        ...awardMasteries(
            actor,
            [
                {
                    constellationId: 'magic',
                    experience: MASTERY_REWARDS.magicChapter,
                },
            ],
            { now, factors, evidence: ['arcana'] }
        ),
    ]
}

export function teachMagic(
    actor: GameCharacter,
    student: GameCharacter | undefined,
    now: number
): GameEventPayload[] {
    if (
        !canInteractWith(actor, student, now) ||
        actor.id === student.id ||
        !actor.abilities.known.has('fireball') ||
        student.abilities.known.has('fireball') ||
        student.progression.masteries.magic.level < 3
    ) {
        return []
    }
    if (!canLearnDiscipline(student.abilities.known, 'magic')) {
        return authoredAbilityNotice(actor, 'learning.disciplineConflict')
    }
    const factors = captureMasteryFactors(actor)
    parkCart(actor)
    resetMartyrStreak(actor)
    resetMartyrStreak(student)
    student.abilities.known.add('fireball')
    syncAbilityConstellations(student)
    return [
        {
            actorId: actor.id,
            targetId: student.id,
            kind: 'notice',
            ...authoredPhrase('learning.fireboltTaught', {
                student: student.nickname,
            }),
        },
        ...finishConstellationAction(student, {
            constellationIds: ['magic'],
            now,
        }),
        ...awardMasteries(
            actor,
            [
                {
                    constellationId: 'magic',
                    experience: MASTERY_REWARDS.magicTeaching,
                },
            ],
            { now, factors, evidence: ['arcana'] }
        ),
    ]
}

export function chooseDeity(
    actor: GameCharacter,
    guide: GameCharacter | undefined,
    deityId: DeityId,
    now: number
): GameEventPayload[] {
    if (!canInteractWith(actor, guide, now)) {
        return []
    }
    if (
        guide.heroClass !== 'cleric' &&
        !guide.tags.has('cleric') &&
        !guide.tags.has('shrine')
    ) {
        return []
    }
    if (!knowsAbility(actor, prayerAbilityForDeity(deityId))) {
        return authoredAbilityNotice(actor, 'learning.prayerRequired')
    }
    if (actor.progression.patron === deityId) {
        return []
    }
    parkCart(actor)
    resetMartyrStreak(actor)
    actor.progression.patron = deityId
    return [
        {
            actorId: actor.id,
            targetId: guide.id,
            kind: 'notice',
            text: authoredRussian('learning.patronChosen', {
                patron: deityDefinitions[deityId].name,
                domain: deityDefinitions[deityId].domain,
            }),
            textMessage: {
                ...authoredMessage('learning.patronChosen'),
                messageParams: {
                    patron: { key: `game.deity.${deityId}` },
                    domain: { key: `game.deityDomain.${deityId}` },
                },
            },
        },
    ]
}

export function learnAbility(
    actor: GameCharacter,
    teacher: GameCharacter | undefined,
    id: LearnAbilityId,
    context: AbilityContext
): GameEventPayload[] {
    if (
        !canInteractWith(actor, teacher, context.now) ||
        !context.navigation.hasLineOfSight(actor.position, teacher.position)
    ) {
        return authoredAbilityNotice(actor, 'learning.approachTeacher')
    }
    if (knowsAbility(actor, id)) {
        return authoredAbilityNotice(actor, 'learning.alreadyKnown')
    }
    if (
        id !== 'shot' &&
        !canLearnDiscipline(
            actor.abilities.known,
            isPrayerAbility(id) ? 'prayer' : 'magic'
        )
    ) {
        return authoredAbilityNotice(actor, 'learning.disciplineConflict')
    }
    if (!teachesAbility(teacher, id)) {
        return authoredAbilityNotice(actor, 'learning.teacherUnavailable')
    }
    parkCart(actor)
    resetMartyrStreak(actor)
    actor.abilities.known.add(id)
    if (
        isPrayerAbility(id) &&
        !knowsAbility(actor, prayerAbilityForDeity(actor.progression.patron))
    ) {
        actor.progression.patron = PRAYER_SCHOOL_DEFINITIONS[id].deityId
    }
    syncAbilityConstellations(actor)
    const path: ConstellationId = isPrayerAbility(id)
        ? PRAYER_SCHOOL_DEFINITIONS[id].constellationId
        : id === 'shot'
          ? 'arrow'
          : 'magic'
    return [
        ...authoredAbilityNotice(actor, 'learning.abilityLearned'),
        ...finishConstellationAction(actor, {
            constellationIds: [path],
            now: context.now,
            random: context.random,
        }),
    ]
}

function teachesAbility(teacher: GameCharacter, id: LearnAbilityId): boolean {
    if (isPrayerAbility(id)) {
        return knowsAbility(teacher, id)
    }
    if (id === 'shot') {
        return teacher.tags.has('veteran') || teacher.id === 'npc_veteran_1'
    }
    return teacher.tags.has('scholar')
}
