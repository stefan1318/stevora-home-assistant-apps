# План A · Одит на зависимостите от Home Assistant Frontend

База `b1e436e79a041d86c3003d8702271401e2d0de03`, проверена срещу Git tag `stevora-os-lab-v1.3.2`. A00 е PR #54 с head `62abce0a9f886cd39510a7162ca6f5af4e197d56`. Прегледът сравнява source и маршрути на тази версия. Няма достъпни приложения към референтния чат или локален `/mnt/data` с двата файла v1.2.

## Матрица

| Област | Точна зависимост или работещ път в 1.3.2 | Покритие в този клон и оставаща проверка |
| --- | --- | --- |
| Root, routing и assets | Gateway сервира STEVORA SPA и проксира `/auth/*`, `/config/*`, `/profile/*`, `/frontend_latest/*`, `/frontend_es5/*`, `/onboarding/*`, `/static/*`, `/brands/*`, `/local/*`, `/hacsfiles/*`, `/stevora*`, manifest и service worker. Core API и WS минават през `/api/*`. | STEVORA root забранява frames чрез CSP. HA route allowlist остава за съвместимост и recovery. `/recovery` насочва към Core настройките. Реалното разрешение за достъп през този маршрут предстои да се провери с отделни роли. |
| Вход, OAuth, onboarding | Бутонът на native root пренасочва към `/auth/authorize`. `gateway/login.go` само брандира HTML с `ha-authorize` и stock JS. Собственик, дом, analytics и интеграционен onboarding са native срещу Core ledger. | Native вход с вградения HA provider и MFA код, през `/auth/login_flow` и `/auth/token`. Проверката на парола, MFA, активен потребител и token lifecycle е в Core. Мобилният OAuth път още сервира stock JS. Други auth providers и MFA с избор на метод са извън тази имплементация. |
| Настройки и профил | Home, region, IPv4, wall panels, Core configuration check и системни операции са native. `/config/dashboard` е общ iframe. Езикът ползва `frontend/get_user_data` и `frontend/set_user_data`. | Iframe е премахнат. `stevora/os/v1/profile/get\|set` чете и записва език за автентикирания потребител. При липса на native запис чете само старата STEVORA настройка от потребителския Store. Нужен е инвентар за останалите Core страници, включително Areas/Floors/Labels, IPv6/Wi‑Fi, logs и diagnostics. |
| Интеграции | Native config/options flow чете Core REST schema. `HA-Frontend-Base` е origin за callback URL. `flows.js` поддържа меню, полета, QR, progress и външен HTTPS доставчик. | Съществуващият път се използва. Нужни са реални reauth/reconfigure и OAuth callback тестове. Специализирани селектори и HA страници, изисквани от отделни интеграции, остават извън доказаното покритие. |
| Устройства и помещения | Native managers редактират STEVORA профили и видимост. Adaptive v2 групира child по HA device registry, с ограничен toggle при изрично включване. | Вложени действия за подсветка според поддържани яркост, цвят, Kelvin и ефект. Няма самостоятелна плочка. Parent трябва да е видим в същата група, а HA правата и текущото състояние се проверяват при команда. Ръчно persisted mapping и редактиране на целия HA registry lifecycle остават отворени. |
| Автоматизации и сцени | Native списък и действия чрез scoped v2, ограничен automation composer пише `/api/config/automation/config/*`. | Запазен. Пълно редактиране на съществуващи автоматизации, traces, blueprints, scripts и scenes CRUD са отворени. |
| Assist | Native текст и voice run с конфигурирани агенти и pipeline. STEVORA per-user/default routing е native, engine configuration е iframe към `/config/voice-assistants/assistants`. | Native редактор за създаване, редактиране и предпочитан pipeline с Core `assist_pipeline/pipeline/*`. Запазва wake-word настройките на съществуващ pipeline. Остават пълният lifecycle на pipeline, настройка на wake-word/satellite и проверка на реални providers. |
| Потребители и MFA | Native edit, локална смяна на парола и дълготрайни токени. MFA изисква iframe `/profile/security`. | Native TOTP настройка и отмяна, създаване на потребител, отделно свързване на локални credentials и изтриване през Core. Двете стъпки за създаване позволяват довършване от списъка при прекъсване. Остават owner reset и реални откази при ограничени роли. |
| Supervisor и Apps | Core `supervisor/api` е съществуващият admin bridge. Native каталог, install/start/stop/update/options/logs. Ingress отваря собствената страница на приложение през `/api/hassio_ingress/*`. | App web UI е собственост на конкретния add-on. Нужни са реални Supervisor runtime, ingress, repo lifecycle и аварийна проверка. |
| Архиви | Native списък/създаване; restore, download и настройките са в iframe `/config/backup`. | Native restore на локален пълен архив след потвърждение, през admin-authorized Core → Supervisor. Приета заявка не доказва приключил restore. Остават import/export, график, частично и remote възстановяване и проверка върху отделна VM. |
| Updates и recovery | Native Update Center със `/stevora-update`, RAUC, отделни канали и потвърждение. `/recovery` редиректва към `/auth/authorize` без OAuth параметри. | OTA договорът остава както в 1.3.2. Тест покрива `/recovery` до конфигурационния маршрут. Recovery от конзола, успешен restore и boot/rollback остават самостоятелни проверки. |

## Зависимости при стартиране

`distribution/native-image/scripts/patch-data-partition.py` генерира `default_config:`. Това зарежда frontend компонента в Core. `custom_components/stevora/manifest.json` също изисква `frontend` и `panel_custom`, а `__init__.py` запазва compatibility панела и статичния каталог `/stevora_static`. Native bootstrap не регистрира legacy панела. Блокирането на frontend HTTP заявки в браузър доказва независимост на упражнените UI потоци, докато премахване на startup зависимостите изисква отделна проверка с изключен компонент и работещ recovery.

За да се приеме пълното покритие, изпълни матрицата на изолирана инсталация с native клиент, ограничен акаунт и администратор. Проследи мрежовите заявки и Core/Supervisor статуса. Възстанови отделно копие от пълен архив, провери завършилия job и потвърди входа, устройствените идентификатори и настройките след рестарт. Провери native OAuth на Android и iOS и старите v1/v2 клиенти с новите child действия. Преди експеримент с изключване на компонента запази bootable копие на диска и независимо проверен конзолен recovery. Връщането на source промените става с revert. Старият профилен запис остава достъпен за LAB 1.3.2.

## Upstream договори

- [Core login flow](https://github.com/home-assistant/core/blob/dev/homeassistant/components/auth/login_flow.py)
- [Core account administration](https://github.com/home-assistant/core/blob/dev/homeassistant/components/config/auth.py)
- [Core MFA setup](https://github.com/home-assistant/core/blob/dev/homeassistant/components/auth/mfa_setup_flow.py)
- [Core Assist pipeline storage API](https://github.com/home-assistant/core/blob/dev/homeassistant/components/assist_pipeline/pipeline.py)
- [Core Supervisor authorization](https://github.com/home-assistant/core/blob/dev/homeassistant/components/hassio/websocket_api.py)
- [Supervisor full restore](https://github.com/home-assistant/supervisor/blob/main/supervisor/api/backups.py)

Договорите са сверени по source. Точните версии на Core и Supervisor върху отделна 1.3.2 VM са част от runtime приемането.
