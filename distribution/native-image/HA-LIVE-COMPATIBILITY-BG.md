# Приемателен одит на чиста STEVORA UTM инсталация

Инсталирана база: PR #63, ARM64 build `8422ab34c2d040ab14ac815b15d02ad7dbbb7c5a`.
Петте обслужени Native UI скрипта и двата проверени файла на адаптера
съвпадат с изходния код. CI build и QEMU са успешни за тази база.

## Резултати от инсталацията

| Проверка | Резултат |
| --- | --- |
| Boot, gateway, HA Core | Gateway отговаря на 80, Core 2026.12.0 е RUNNING на 8123. HTTP store няма pending. Recovery и safe mode са изключени. |
| HTTP и удостоверяване | Native UI и health отговарят с 200. Защитените Core API заявки без идентификация получават 401. Onboarding е отчетен като завършен. |
| Registry и live state | 12 физически или служебни записа на устройства и 69 регистрирани entities. Не всички имат активен live state. Действията са сверени през локалния Supervisor WebSocket с административен системен контекст. |
| TV и дистанционно | Активната HA интеграция обявява on/off, относителна сила на звука и mute. Те присъстват в Native Experience. Интеграцията не обявява абсолютен volume setter. Отделно remote entity допринася on/off в същата група. Другият Cast entity е изключен в HA. |
| Прахосмукачка | HA обявява start, stop, dock и fan speed при състояние unknown. Native Experience на инсталираната база връща празен списък от действия, защото приравнява unknown с липса на право за действие. HA More Info разрешава приложимите команди, докато entity е различно от unavailable. |
| Физическо изпълнение и акаунти | Не са изпращани команди към устройствата. Реално физическо изпълнение и разграничаване на правата на конкретни потребителски акаунти остават за приемане. |

## Общото правило

Поправката различава `unknown` от `unavailable` за HA домейна `vacuum`.
Action каталогът изисква право за контрол, налична HA услуга и съответния
feature флаг. Телеметрията запазва статус unknown. Старт при cleaning
и дублирано връщане при returning се филтрират по състоянието.
Домейнът, HA регистрите и live данните определят поведението във всеки дом.

## Зависимости от HA

- Core е източник на удостоверяване, device и entity регистри, states,
  config flows и изпълнение на услуги. Native UI използва Core и вградената
  STEVORA интеграция за каталога, обхвата и правата.
- HA Supervisor обслужва Apps, ingress и системните операции. Собственият
  интерфейс на отворен App може да се вижда през ingress.
- `/recovery` връща 307 към `/config/dashboard`. Gateway обслужва този
  маршрут чрез стандартния HA frontend. Вграденият адаптер продължава да
  декларира `frontend` и `panel_custom` като HA зависимости.
- Ползваните реални интеграции определят поддържаните функции. Външни OAuth
  страници, специфични HA selectors, медийни браузъри и картографиране на
  роботи са отделни от текущия native контролен договор.
- [Матрица по HA домейни](HA-DOMAIN-COVERAGE-BG.md) и
  [административна матрица](NATIVE-ADMIN-GAPS-BG.md).

[HA Vacuum entity](https://contributors.home-assistant.io/core/entities/vacuum/) ·
[HA frontend vacuum state gates](https://github.com/home-assistant/frontend/blob/dev/src/data/vacuum.ts)
