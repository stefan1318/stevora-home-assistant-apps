# A00 · API съвместимост

| Транспорт и договор | Поведение на избраната база | Правило за следващите пакети |
| --- | --- | --- |
| HA OAuth и `/api/websocket` | Съществуващ вход, live states и HA разрешения. Системните действия минават през сървърната граница | Пази работещите HA adapters и recovery. Supervisor credentials остават на сървъра |
| `stevora/os/v1/manifest` и `/subscribe` | Наследен scoped manifest с клиентски потребители | Пази shape и IDs през миграцията. Премахването изисква известен списък клиенти, обявен прозорец и проверен upgrade |
| `stevora/os/v1/capabilities`, `/subscribe`, `/action` | V1 snapshot и scoped actions. Одобрените панели използват v2 session | Запази v1 семантиката, включително старото поведение за backlight. Не превръщай fallback в разрешение за команда |
| `stevora/os/v2/manifest`, `stevora/os/v2/experience[/subscribe]` | Negotiation със `supported_schema_versions`, scoped `installation_id` и BG/EN. V2 публикува `device_id` и marker `advanced_child` | Клиентът показва вложените функции от сървърния каталог. Новите незадължителни полета са additive, а несъвместима промяна получава нова версия |
| `stevora/os/v2/experience/action` | Версия, installation, capability/action, parameters и request ID. Одобрените панели имат `panel_id`. Сървърът пресмята текущия scoped каталог | Реалните права, наличност и confirmation се проверяват при изпълнение. Без повторение на команда с нов request ID при неизвестен изход |
| Update Center | Gateway, Supervisor и RAUC следват отделна системна авторизация | Разграничи автоматично изтегляне от администраторски потвърдена инсталация, lab от stable и UTM от Pi. Проверка на доверения publisher, target и версия |

При `unsupported_version` или липсваща команда клиентът може да използва поддържания legacy snapshot. При `installation_mismatch`, logout или смяна на акаунт изчиства scoped cache и subscriptions. При offline показва последното състояние само за четене. След reconnect изчаква валидна идентичност и актуален snapshot преди команди. Отказ по права не задейства fallback. A00 не променя API версията или полетата. V2 каталогът вече пропуска и двусмислен child без основна capability, когато child има празна entity category.

## Потребители и зависимости

| Клиент | Фиксиран SHA | Наличен код и работа за A05/A10 |
| --- | --- | --- |
| Android `Ha_android` | `490895d66af2deb0dc3d62714206821f397295ea`, `codex/unified-nextgen-android` | `StevoraManifestSync` използва v1 manifest. `StevoraAdaptiveActions` чете v2 child marker и съпоставя `device_id` и area. `StevoraLivePanel` има вложен контрол и legacy name filters. Gradle/JDK и Android SDK са платформа за build. Нужен е общ fixture и проверка на Native Panel и телефон |
| iOS `stevora-ios-private` | `0f6abf4e7de10c6cfd3ecca41aefeb5d46bee710`, `codex/unified-nextgen-ios` | `StevoraLiveUpdates` заявява v2 experience и manifest и поддържа v1 subscription. `StevoraModel` и `StevoraViews` имат вложена подсветка, v2 action и legacy name filters. Native app изисква Xcode, SwiftPM и генерирания STEVORA проект. Нужни са simulator contract и подписан device run при A10 |
| iOS mirror `HA_iOS` | `901ca81a63d39d670bc6cd48b2e73c043d0086a4`, `main` | Policy branch променя само `STEVORA_AGENTS.md`. Общият Personal Team head е `74523a5de8ff79ad1e1d5ea31fe9ad454c17a7f8` и е отделен build път |
| Home Panel в OS | OS SHA от ADR | Native `app.js` има вложен toggle. Legacy `stevora-panel.js`, panel generator и `stevora-os` preview запазват старите филтри. Миграция с общ backend behavior и проверка на fallback |

Android, private iOS и mirror policy клоновете са съответно `06600c495b78cd1576e16807b06da548e65f481e`, `789dd94d25c1bd58ec491f38663360e59a92fa08` и `4d376b3b9aeb02fd54e00cef8745c0f11779d69c`. GitHub compare показа само `STEVORA_AGENTS.md` във всеки. A00 одитира мобилните source договори. Mobile build/sign/device тестовете са отворени.

Тестовата матрица за доставка включва v1-only и v2 OS, администратор и ограничен потребител, два независими дома, unavailable/reconnect, неизвестно additive поле, неподдържана версия, отхвърлени параметри и повторен request ID. При climate + backlight fixture трябва да има една плочка, вложени само разрешени действия, невидим child при изключен достъп и диагностика при непотвърдена принадлежност.

Каталогът v1/v2 може да обяви параметър `{"type":"secret","digits_only":true}` за аларма. Клиентът го въвежда в маскирано поле и изпраща стойността като низ, за да запази водещите нули. Не включва стойността в потвърждения или логове. Клиенти без поддръжка на типа пропускат съответната команда. Достъпът, потвърждението и валидирането в HA остават задължителни.

Native web използва действията от Experience каталога и за осветление, климат, щори, ключове и вентилатори. По-старият списък от manifest остава за наследения изглед. Няма промяна на WebSocket версията. Климатик с поддръжка на диапазон може да обяви `temperature_range` с два числови параметъра `target_temp_low` и `target_temp_high`, изпращани заедно към `climate.set_temperature`. Другите клиенти могат да пропуснат непознатото действие.
