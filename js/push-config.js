// Смена — публичная конфигурация фоновых Web Push-уведомлений.
// Публичный VAPID-ключ не секрет; закрытый ключ хранится только в GitHub Actions secrets.

export const PUSH_CONFIG = {
  enabled: true,
  publicKey: 'BBghBjI_oekgVYSlwmpHa0gA1Ngpe9-Enk7xntdk9zUHeSDOPtpQLmPFEPMO9Ck-n5g9YbE5eNIw06tXSvyGSbc',
  owner: 'TitoIlya',
  repo: 'smena',
  dataBranch: 'push-data',
  // Расписание и технический ключ устройства лежат в ветке push-data этого репозитория,
  // а отправляет уведомления GitHub Actions (.github/workflows/push.yml).
};
