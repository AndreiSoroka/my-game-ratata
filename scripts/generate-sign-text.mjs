import { worldMapLabelKey } from '../contracts/src/worldMapLabels.ts'
import { worldSignMessages } from '../contracts/src/worldSignText.ts'

export function signContent(id) {
    return {
        nameKey: `authored.sign.${id}.name`,
        textKey: `authored.sign.${id}.text`,
    }
}

export function mapObjectContent(nameId, textId) {
    return {
        nameKey: worldMapLabelKey(nameId),
        ...(textId === undefined ? {} : { textKey: worldMapLabelKey(textId) }),
    }
}

export function mapMessageText(key) {
    const pair = worldSignMessages[key]
    if (!pair) throw new Error(`Missing map text: ${key}`)
    return pair[0]
}

export function mapTextProperties({ nameKey, textKey }) {
    return [
        { name: 'nameMessageKey', type: 'string', value: nameKey },
        ...(textKey === undefined
            ? []
            : [{ name: 'textMessageKey', type: 'string', value: textKey }]),
    ]
}
