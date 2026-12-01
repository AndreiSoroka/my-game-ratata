export const npcStatusText = {
    'authored.worker.request.unavailable': [
        'Это обращение сейчас недоступно.',
        'This request is currently unavailable.',
    ],
    'authored.worker.request.claimed': [
        'Обращение уже принято или у группы есть действующее обращение.',
        'Someone has already accepted this request, or your party has an active request.',
    ],
    'authored.worker.request.alreadyClaimed': [
        'Обращение уже принято.',
        'This request has already been accepted.',
    ],
    'authored.worker.request.notCheckable': [
        'Сейчас нельзя начать проверку этого обращения.',
        'The verification trip cannot start right now.',
    ],
    'authored.worker.request.workerUnavailable': [
        'Работник сейчас не может проверить участок.',
        'The worker cannot check the site right now.',
    ],
    'authored.worker.request.approachClerk': [
        'Подойди к живому распорядителю обращения.',
        'Approach the clerk handling the request.',
    ],
    'authored.worker.request.needTrophy': [
        'Принеси один требуемый трофей в своей сумке.',
        'Bring one required trophy in your bag.',
    ],
    'authored.worker.request.awaitCheck': [
        'Работник ещё не подтвердил рабочий рейс.',
        'The worker has not completed the check yet.',
    ],
    'authored.worker.request.awaitReturn': [
        'Дождись живого работника у распорядителя.',
        'Wait for the worker to return to the clerk.',
    ],
    'authored.worker.request.dangerReturned': [
        'На участке снова опасно. Нужен новый рабочий рейс.',
        'The site is dangerous again. The worker needs to check it again.',
    ],
    'authored.worker.request.notAccepted': [
        'Нет такого принятого обращения.',
        'This request has not been accepted.',
    ],
    'authored.worker.request.noResource': [
        'На рабочем участке не осталось подходящего ресурса.',
        'There is no suitable resource left at the worksite.',
    ],
    'authored.worker.request.noResourceRoute': [
        'К рабочему ресурсу нет доступного пути.',
        'There is no open route to the resource.',
    ],
    'authored.worker.request.awaitBreak': [
        'Работник ждёт окончания обычной рабочей паузы.',
        'The worker is waiting for the regular break to end.',
    ],
    'authored.worker.request.noHarvest': [
        'Сейчас добыча недоступна.',
        'Gathering is currently unavailable.',
    ],
    'authored.worker.request.missingPlot': [
        'Рабочая грядка больше не существует.',
        'The work plot no longer exists.',
    ],
    'authored.worker.request.noPlotRoute': [
        'К рабочей грядке нет доступного пути.',
        'There is no open route to the work plot.',
    ],
    'authored.worker.request.awaitRipening': [
        'Работник ждёт созревания настоящего урожая.',
        'The worker is waiting for the crop to ripen.',
    ],
    'authored.worker.request.needSeed': [
        'Для настоящего посева на проверке нужно семя пшеницы.',
        'The worker needs a wheat seed for the test planting.',
    ],
    'authored.worker.request.seedSupplierUnavailable': [
        'Городской поставщик семян сейчас недоступен.',
        'The city seed supplier is currently unavailable.',
    ],
    'authored.worker.request.seedSupplierRoute': [
        'К поставщику семян нет доступного пути.',
        'There is no open route to the seed supplier.',
    ],
    'authored.worker.request.getSeed': [
        'Работник идёт к городскому поставщику за семенем для проверки.',
        'The worker is going to the city supplier for a test planting seed.',
    ],
    'authored.worker.request.seedReceived': [
        'Семя получено. Работник возвращается на участок для посева.',
        'The worker received a seed and is returning to the plot to sow it.',
    ],
    'authored.worker.request.seedRefused': [
        'Городской поставщик не выдал семя для проверки.',
        'The city supplier did not issue a test planting seed.',
    ],
    'authored.worker.request.seedBagFull': [
        'В рюкзаке нет места для семени. Зерно не потрачено.',
        'There is no room for a seed. No grain was spent.',
    ],
    'authored.npc.quest.rewardReplacement': [
        'Обещанная награда пропала. Нужны новые условия и ваше согласие; ничего не будет создано взамен.',
        'The promised reward is gone. Agree on new terms with the quest giver. No replacement will be created.',
    ],
    'authored.npc.quest.partyUnavailable': [
        'Группа договора больше недоступна.',
        'The group assigned to this contract is no longer available.',
    ],
    'authored.npc.status.controlChanged': [
        'Управление спутником изменилось во время ответа.',
        'Control of the companion changed while the reply was pending.',
    ],
    'authored.npc.status.unheard': [
        'Собеседник вне слышимости; реплика не отправлена.',
        'The player was out of hearing range. The reply was undelivered.',
    ],
    'authored.npc.status.receded': [
        'Собеседник отошёл; ответ не произнесён.',
        'The player moved away before the response.',
    ],
    'authored.npc.status.tooMany': [
        'Очередь переполнена; сообщение не обработано.',
        'The request queue is full. The message was skipped.',
    ],
    'authored.npc.status.claimed': [
        'Поручение недоступно или уже принято.',
        'The task is unavailable or has already been accepted.',
    ],
    'authored.npc.status.declined': [
        'Действие отклонено.',
        'The action was declined.',
    ],
    'authored.npc.status.dialogueOnly': [
        'Я могу объяснить известное мне, но не принимаю такое действие.',
        'I can share what I know, but I cannot take that action.',
    ],
    'authored.npc.status.noReply': [
        'Не удалось подготовить ответ на языке разговора.',
        'A reply in the conversation language was unavailable.',
    ],
    'authored.npc.status.couldNotStart': [
        'Сейчас не получилось начать поручение.',
        'The task could not be started.',
    ],
    'authored.npc.status.cancelled': [
        'Поручение отменено.',
        'The task was cancelled.',
    ],
    'authored.npc.status.deadline': [
        'Не получилось закончить поручение за отведённое время.',
        'The task could not be finished in time.',
    ],
    'authored.npc.status.budget': [
        'Лимит размышлений исчерпан. Попробуй позже.',
        'The reasoning limit has been reached. Try again later.',
    ],
    'authored.npc.status.backgroundBudget': [
        'Я пока исчерпала время на размышления. Попробуем позже.',
        'I need some time before I can think this over again.',
    ],
    'authored.npc.status.unavailable': [
        'Сейчас не получается обдумать поручение. Попробуй обратиться ко мне позже.',
        'I cannot think this over right now. Try asking me later.',
    ],
    'authored.npc.status.guideWaiting': [
        'Собеседник не вернулся к проводнику.',
        'The player did not return to the guide.',
    ],
    'authored.npc.status.guideStopped': [
        'Сопровождение прервано: истекло время или изменилась локация.',
        'The escort stopped because time expired or the location changed.',
    ],
} as const
