# План A · Нативни административни потоци

База на пакета е PR #55, `d440beeaab547a896fcc3f0638d2cc4cfb51f99c`, върху A00 PR #54, `62abce0a9f886cd39510a7162ca6f5af4e197d56`. Приложени са AGENTS.md и каноничната архитектурна политика. A02 описва одита на LAB 1.3.2. Тази матрица отразява промените след него.

| Област | Проверен път в PR #55 | Промяна и оставащо приемане |
| --- | --- | --- |
| Root, вход и onboarding | Нативен SPA, Core REST/WebSocket, локален вход с код за MFA. Gateway проксира stock routes за несъвместими клиенти и recovery. | Новият вход обслужва установените Android и STEVORA iOS двойки client ID и callback без stock JS. Core валидира credentials, callback и MFA и издава кода. iOS изисква S256 и изпраща verifier към Core. Android запазва текущия договор без PKCE, освен ако самият клиент подаде S256. MFA изборът ползва разрешените от Core методи. Остават физическите клиенти, други identity providers и други MFA схеми. |
| Автоматизации | Прост редактор за един state тригер и едно действие. Сложните автоматизации позволяват преименуване. | Разширен JSON редактор запазва цялата конфигурация на автоматизация с editable ID и делегира проверката на Core. Съдържанието се прочита повторно преди запис. Остават визуалните селектори, traces, управление на blueprints и сцените и скриптовете като отделни обекти. |
| Интеграции | Добавяне и options срещу Core; QR, външен HTTPS доставчик и progress. | Добавен reconfigure за поддържаните записи и възобновяване на discovery и reauth от опашката на Core. Остават provider-specific селектори и реални връщания от конкретни доставчици. |
| Устройства и подсветка | Нативни room/device managers. Опционална вложена подсветка само при разпозната registry връзка. | Администраторът може да запише връзка към конкретна нормална entity на физическо устройство. Записът ползва съществуващата проверка на ревизия. Scoped catalog показва детето само когато посоченият родител е видим в същата група. При преименуване или отпадане на родителската entity е нужно повторно свързване. Legacy v1 и стандартният v2 каталог не получават отделна плочка. |
| Архиви | Списък, създаване на пълен архив и заявка за пълно локално възстановяване чрез Supervisor. | Импорт и експорт през admin API на Core за локалния Supervisor agent. Експортът използва краткотраен подписан URL и запазва наличната защита на файла. Графикът поддържа всеки ден или избрани дни и редактира Core schedule. Съществуващите destinations се пазят. При празен списък първото активиране избира локалния Supervisor agent. Остават жив тест на планиран job, криптиран архив, частично и remote възстановяване. |
| Assist, users, Supervisor/apps, Update Center | Нативни съществуващи операции и отделен add-on ingress. | Ползват се пътищата от A02. Add-on ingress е интерфейс на самото приложение. Липсва пълен runtime lifecycle с различни роли и providers. |
| Bootstrap и recovery | `default_config`, `frontend`, `panel_custom` и stock файлове присъстват. `/recovery` сочи към Core. | Браузърните тестове блокират stock route заявките и симулират Core и Supervisor. Go тестът проверява избора на route. Recovery от конзола, действителен restore, boot и тест с изключен frontend са отделни приемателни проверки. |

## Съвместимост и връщане

Активната роля и сесията продължават да се проверяват от Core и Supervisor. Браузърът не получава Supervisor token. Web входът и синхронизираните мобилни токени запазват съществуващите Core договори. Новото поле за родителя е опционално и се записва в съществуващия STEVORA profile store. Промяната в gateway може да се върне с revert на този пакет. Записаните от потребителя автоматизации, архиви и графици са данни в Core/Supervisor и се управляват независимо от версията на интерфейса.

## Сверени upstream договори

- [Core login flow, redirect и PKCE](https://github.com/home-assistant/core/blob/dev/homeassistant/components/auth/login_flow.py)
- [Core config entry flows](https://github.com/home-assistant/core/blob/dev/homeassistant/components/config/config_entries.py)
- [Core backup upload/download](https://github.com/home-assistant/core/blob/dev/homeassistant/components/backup/http.py)
- [Core backup schedule и администраторски WS операции](https://github.com/home-assistant/core/blob/dev/homeassistant/components/backup/websocket.py)
