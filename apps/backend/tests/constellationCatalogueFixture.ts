import { constellationCatalogFor } from '../src/game/constellationNodes'
import { undeadExpansionStars } from '../src/game/constellationUndead'

// Historical core counts predate the Undead expansion, Artisan and Bone exchange.
const expansionIds = new Set(undeadExpansionStars.map(({ id }) => id))

export const catalogueWithoutUndeadExpansion = constellationCatalogFor(
    'human'
).filter(
    ({ id, constellationId }) =>
        constellationId !== 'artisan' &&
        !expansionIds.has(id) &&
        !id.startsWith('prayer_grave.skeleton_heal')
)
