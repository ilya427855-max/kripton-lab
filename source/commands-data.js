'use strict';
(() => {
  const commonCooldown = 'Общий интервал между командами — 2 секунды.';
  const commands = [
    {
      id:'profile',category:'ДОСЬЕ И НАВИГАЦИЯ',name:'Моё досье',command:'!профиль',aliases:['!досье','!profile'],cost:0,cooldown:commonCooldown,
      description:'Команда чата и оверлея. Во время перехода старый бот может показывать неактуальные данные; рабочий баланс смотри в досье D1.'
    },
    {
      id:'experiment',category:'РЕАКТОР',name:'Штатный эксперимент',command:'!эксперимент',aliases:['!exp','!опыт'],cost:0,cooldown:'Одна попытка в сутки, сброс в 00:00 UTC (03:00 МСК). Доступ с 250 XP. Карантин 10–60 минут. ' + commonCooldown,
      description:'12 возможных исходов: 60% потери XP, 5% нейтральный исход, 35% положительный исход. Потери до 220 XP и 2 Kr-36; награда до 750 XP и 3 Kr-36. Сначала подтвердите правила в личном кабинете.'
    },
    {
      id:'cat-pet',category:'ЛАБОРАТОРНЫЙ КОТ',name:'Погладить кота',command:'!кот',aliases:['!погладить'],cost:0,cooldown:'Личный интервал — 45 секунд. ' + commonCooldown,
      description:'Два награждаемых поглаживания в сутки: 5 XP, с шансом 10% — 10 XP. После лимита только анимация.'
    },
    {
      id:'cat-feed',category:'ЛАБОРАТОРНЫЙ КОТ',name:'Покормить кота',command:'!кормить',aliases:['!покормить'],cost:0,cooldown:'Личный интервал — 90 секунд. Подарок Kr-36 — не чаще одного раза в сутки. ' + commonCooldown,
      description:'Два награждаемых кормления в сутки: по 7 XP. Шанс подарка 5% за кормление, максимум один Kr-36 за сутки. После лимита только анимация.'
    },
    {
      id:'cat-bite',category:'ЛАБОРАТОРНЫЙ КОТ',name:'Тактический кусь',command:'!кусь',aliases:[],cost:0,cooldown:'Личный интервал — 30 секунд. ' + commonCooldown,
      description:'Проверь реакцию маскота: с шансом 40% кот сделает кусь, иначе увернётся. Эта команда не начисляет опыт или изотопы.'
    },
    {
      id:'capsule',category:'КАПСУЛА ДНЯ',name:'Открыть капсулу / резервный код',command:'',syntax:'!код KRP-XXXXXXXX риск',action:'capsule',aliases:['!код','!капсула','!claim'],cost:0,cooldown:'Одна погашенная капсула в сутки, сброс в 00:00 UTC (03:00 МСК). ' + commonCooldown,
      description:'Капсула дня: 12 исходов, 65% риска потери XP. Доступ с 250 XP, одна попытка в сутки на сайте или через резервную команду !код KRP-XXXXXXXX риск.'
    },
    {
      id:'market',category:'ЧЁРНЫЙ РЫНОК',name:'Открыть личный терминал',command:'',action:'market',aliases:[],cost:0,cooldown:commonCooldown,
      description:'Войдите через Twitch в личный терминал. Покупки, экипировка и снятие косметики доступны на сайте. Цена фиксирована; приобретённый предмет оплачивается один раз.'
    },
    {
      id:'coffee',category:'ЧЁРНЫЙ РЫНОК',name:'Кофе лаборантам',command:'',action:'market',aliases:[],cost:2,cooldown:'Одна покупка в сутки, без накопления зарядов.',
      description:'Персональный бонус +2 XP к следующим 10 подходящим начислениям за чат, максимум +20 XP за покупку. Работает только во время трансляции.'
    },
    {
      id:'top',category:'ДОСЬЕ И НАВИГАЦИЯ',name:'Топ исследователей в чате',command:'!топ',aliases:['!лидеры','!top'],cost:0,cooldown:commonCooldown,
      description:'Команда рейтинга в чате. Актуальный топ-10 новой базы D1 доступен в Зале славы; бот ещё подключается к V4.'
    },
    {
      id:'level',category:'ДОСЬЕ И НАВИГАЦИЯ',name:'Мой уровень допуска',command:'!уровень',aliases:['!допуск','!lvl'],cost:0,cooldown:commonCooldown,
      description:'Узнай текущий ранг в чате и покажи полосу уровня в оверлее. Бот также пришлёт ссылку на терминал с твоим ником.'
    },
    {
      id:'site',category:'ДОСЬЕ И НАВИГАЦИЯ',name:'Ссылка на мой терминал',command:'!сайт',aliases:['!терминал','!web','!link'],cost:0,cooldown:commonCooldown,
      description:'Получи ссылку на сайт лаборатории с параметром твоего Twitch-ника. Адрес задаётся в коде бота.'
    },
    {
      id:'equip-title',category:'ГАРДЕРОБ',name:'Выбрать звание',command:'',syntax:'!титул <название>',action:'wardrobe',aliases:['!титул'],cost:0,cooldown:commonCooldown,
      description:'Открой гардероб, выбери доступное звание и скопируй точную команду. Право на звание проверяет бот; повторное надевание не расходует изотопы.',
      options:[
        {name:'Стажёр',command:'!титул Стажёр',condition:'Базовое звание, доступно всем.'},
        {name:'Лаборант',command:'!титул Лаборант',condition:'Базовое звание, доступно всем.'},
        {name:'Следопыт бункера',command:'!титул Следопыт бункера',condition:'Не менее 10 активных дней в данных бота.'},
        {name:'Укротитель Плазмы',command:'!титул Укротитель Плазмы',condition:'Не менее 25 экспериментов.'},
        {name:'Контрабандист Ядра',command:'!титул Контрабандист Ядра',condition:'Сохранённый флаг покупки титула.'},
        {name:'Создатель Вселенной',command:'!титул Создатель Вселенной',condition:'Уровень 20.'},
        {name:'Верховный Архитектор Сингулярности',command:'!титул Верховный Архитектор Сингулярности',condition:'Уровень 20.'}
      ]
    },
    {
      id:'equip-badge',category:'ГАРДЕРОБ',name:'Выбрать значок',command:'',syntax:'!значок <название>',action:'wardrobe',aliases:['!значок'],cost:0,cooldown:commonCooldown,
      description:'Перейди в гардероб за точной командой значка. Бот отдельно проверяет уровень, число действий с котом или сохранённый флаг покупки.',
      options:[
        {name:'[Стажёр]',command:'!значок [Стажёр]',condition:'Базовый значок, доступен всем.'},
        {name:'[🐾]',command:'!значок [🐾]',condition:'Не менее 15 действий с котом в данных бота.'},
        {name:'[⚡]',command:'!значок [⚡]',condition:'Уровень 10 или выше.'},
        {name:'[☣️]',command:'!значок [☣️]',condition:'Сохранённый флаг покупки значка Синдиката.'}
      ]
    },
    {
      id:'clear-title',category:'ГАРДЕРОБ',name:'Снять звание',command:'!титул снять',aliases:[],cost:0,cooldown:commonCooldown,
      description:'Убери активное звание из профиля и оверлея. Купленный допуск к титулу остаётся в данных бота.'
    },
    {
      id:'clear-badge',category:'ГАРДЕРОБ',name:'Снять значок',command:'!значок снять',aliases:[],cost:0,cooldown:commonCooldown,
      description:'Убери активный значок из профиля и оверлея. Купленный допуск к значку остаётся в данных бота.'
    }
  ];
  window.KRIPTON_COMMANDS = Object.freeze(commands.map(command => Object.freeze({
    ...command,
    aliases:Object.freeze([...command.aliases]),
    ...(command.options ? {options:Object.freeze(command.options.map(option => Object.freeze({...option})))} : {})
  })));
})();
