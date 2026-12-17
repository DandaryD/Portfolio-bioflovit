-- BioFlovit — migration inicial, escrita e conferida à mão contra
-- prisma/schema.prisma.
--
-- NÃO APLICADA. A quota de conexões do MySQL da Hostinger ainda não foi
-- confirmada como resolvida; aplicar esta migration exige autorização
-- explícita (npm run db:migrate:deploy, em etapa posterior).
--
-- Conferência feita sem banco: cada model, coluna, tipo, @map, enum,
-- unicidade, índice e chave estrangeira do schema tem uma linha aqui.
-- UUID e updated_at são gerados pelo cliente Prisma, por isso não têm
-- DEFAULT no banco; created_at/received_at usam CURRENT_TIMESTAMP(3).

-- users: identidade única de autenticação (admin/representante/
-- profissional). E-mail único é a chave de login; password_hash guarda só
-- o hash Argon2id; role é o papel do RBAC; active desativa sem excluir.
-- CreateTable
CREATE TABLE `users` (
    `id` VARCHAR(36) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `role` ENUM('ADMIN', 'REPRESENTATIVE', 'PROFESSIONAL') NOT NULL,
    `active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_users_email`(`email`),
    INDEX `idx_users_role_active`(`role`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- representatives: perfil 1:1 do usuário representante (user_id único).
-- WhatsApp opcional. É o dono da carteira de profissionais.
-- CreateTable
CREATE TABLE `representatives` (
    `id` VARCHAR(36) NOT NULL,
    `user_id` VARCHAR(36) NOT NULL,
    `whatsapp` VARCHAR(20) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_representatives_user_id`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- professionals: perfil 1:1 do profissional de saúde, sempre vinculado a
-- um representante. Categoria e conselho são enums (CRM não é universal);
-- o trio (registration_type, registration_number, registration_state) é
-- único para o mesmo registro não ser cadastrado duas vezes.
-- CreateTable
CREATE TABLE `professionals` (
    `id` VARCHAR(36) NOT NULL,
    `user_id` VARCHAR(36) NOT NULL,
    `representative_id` VARCHAR(36) NOT NULL,
    `whatsapp` VARCHAR(20) NOT NULL,
    `specialty` VARCHAR(150) NOT NULL,
    `professional_type` ENUM('PHYSICIAN', 'NUTRITIONIST', 'DENTIST', 'PHYSIOTHERAPIST', 'PSYCHOLOGIST', 'NURSE', 'PHARMACIST', 'OTHER') NOT NULL,
    `registration_type` ENUM('CRM', 'CRN', 'CRO', 'CREFITO', 'CRP', 'COREN', 'CRF', 'OTHER') NOT NULL,
    `registration_number` VARCHAR(40) NOT NULL,
    `registration_state` VARCHAR(2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_professionals_user_id`(`user_id`),
    UNIQUE INDEX `uq_professionals_registration`(`registration_type`, `registration_number`, `registration_state`),
    INDEX `idx_professionals_representative`(`representative_id`),
    INDEX `idx_professionals_type`(`professional_type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- refresh_sessions: sessões de refresh rotativo. token_hash único guarda
-- só o SHA-256 do token (o puro vive no cookie HttpOnly); revoked_at marca
-- rotação/revogação; expires_at limita a vida da sessão.
-- CreateTable
CREATE TABLE `refresh_sessions` (
    `id` VARCHAR(36) NOT NULL,
    `user_id` VARCHAR(36) NOT NULL,
    `token_hash` VARCHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_refresh_sessions_token_hash`(`token_hash`),
    INDEX `idx_refresh_sessions_user_revoked`(`user_id`, `revoked_at`),
    INDEX `idx_refresh_sessions_expires`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- coupons: cupom Yampi registrado e vinculado a um profissional. code
-- (textual) e yampi_promocode_id (numérico) são ambos únicos; a atribuição
-- de venda usa o yampi_promocode_id, que é o que o pedido da Yampi traz.
-- CreateTable
CREATE TABLE `coupons` (
    `id` VARCHAR(36) NOT NULL,
    `professional_id` VARCHAR(36) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `yampi_promocode_id` BIGINT NOT NULL,
    `active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_coupons_code`(`code`),
    UNIQUE INDEX `uq_coupons_yampi_promocode_id`(`yampi_promocode_id`),
    INDEX `idx_coupons_professional_active`(`professional_id`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- orders: pedidos da Yampi, um por yampi_order_id (único = idempotência
-- do webhook/importador). Valores DECIMAL(12,2), nunca float. paid_at só
-- nasce de pagamento confirmado e nunca é apagado; last_source_update_at é
-- o relógio anti-regressão de eventos fora de ordem. coupon/professional/
-- representative são a atribuição histórica (NULL = sem dono conhecido);
-- promocode_id bruto fica guardado para atribuição tardia. Sem nenhum dado
-- do comprador. Índices cobrem listagens por profissional/representante,
-- total vendido (paid_at+status) e busca por número/promocode.
-- CreateTable
CREATE TABLE `orders` (
    `id` VARCHAR(36) NOT NULL,
    `yampi_order_id` BIGINT NOT NULL,
    `yampi_order_number` VARCHAR(40) NOT NULL,
    `merchant_id` BIGINT NULL,
    `merchant_alias` VARCHAR(120) NULL,
    `status_alias` VARCHAR(80) NOT NULL,
    `status_name` VARCHAR(150) NULL,
    `promocode_id` BIGINT NULL,
    `coupon_id` VARCHAR(36) NULL,
    `professional_id` VARCHAR(36) NULL,
    `representative_id` VARCHAR(36) NULL,
    `value_total` DECIMAL(12, 2) NOT NULL,
    `value_products` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `value_shipment` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `value_discount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `paid_at` DATETIME(3) NULL,
    `ordered_at` DATETIME(3) NOT NULL,
    `last_source_update_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_orders_yampi_order_id`(`yampi_order_id`),
    INDEX `idx_orders_promocode`(`promocode_id`),
    INDEX `idx_orders_coupon`(`coupon_id`),
    INDEX `idx_orders_professional_ordered`(`professional_id`, `ordered_at`),
    INDEX `idx_orders_representative_ordered`(`representative_id`, `ordered_at`),
    INDEX `idx_orders_paid_status`(`paid_at`, `status_alias`),
    INDEX `idx_orders_ordered_at`(`ordered_at`),
    INDEX `idx_orders_number`(`yampi_order_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- order_items: itens do pedido. Unicidade (order_id, yampi_item_id)
-- impede duplicar item em reprocessamento.
-- CreateTable
CREATE TABLE `order_items` (
    `id` VARCHAR(36) NOT NULL,
    `order_id` VARCHAR(36) NOT NULL,
    `yampi_item_id` BIGINT NULL,
    `title` VARCHAR(500) NOT NULL,
    `sku` VARCHAR(120) NULL,
    `quantity` INTEGER NOT NULL DEFAULT 1,
    `unit_price` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_order_items_order_yampi_item`(`order_id`, `yampi_item_id`),
    INDEX `idx_order_items_order`(`order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- webhook_events: auditoria/idempotência do webhook. body_hash único
-- (SHA-256 dos bytes brutos) reconhece reenvio idêntico; payload é a
-- versão minimizada do parser, nunca o corpo bruto com dados do comprador.
-- CreateTable
CREATE TABLE `webhook_events` (
    `id` VARCHAR(36) NOT NULL,
    `body_hash` VARCHAR(64) NOT NULL,
    `event_type` VARCHAR(80) NOT NULL,
    `yampi_order_id` BIGINT NULL,
    `status` ENUM('PROCESSED', 'IGNORED_OUT_OF_ORDER', 'IGNORED_UNKNOWN_EVENT') NOT NULL,
    `payload` JSON NOT NULL,
    `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `processed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_webhook_events_body_hash`(`body_hash`),
    INDEX `idx_webhook_events_order_received`(`yampi_order_id`, `received_at`),
    INDEX `idx_webhook_events_type_status`(`event_type`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Chaves estrangeiras (criadas depois das tabelas, na ordem do schema):
-- perfis e cupons usam RESTRICT (não apaga quem tem histórico); sessões e
-- itens usam CASCADE (não existem sem o dono); atribuição do pedido usa
-- SET NULL (apagar cadastro não apaga a venda, só desvincula).
-- AddForeignKey
ALTER TABLE `representatives`
    ADD CONSTRAINT `fk_representatives_user`
    FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `professionals`
    ADD CONSTRAINT `fk_professionals_user`
    FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `professionals`
    ADD CONSTRAINT `fk_professionals_representative`
    FOREIGN KEY (`representative_id`) REFERENCES `representatives`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refresh_sessions`
    ADD CONSTRAINT `fk_refresh_sessions_user`
    FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `coupons`
    ADD CONSTRAINT `fk_coupons_professional`
    FOREIGN KEY (`professional_id`) REFERENCES `professionals`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders`
    ADD CONSTRAINT `fk_orders_coupon`
    FOREIGN KEY (`coupon_id`) REFERENCES `coupons`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders`
    ADD CONSTRAINT `fk_orders_professional`
    FOREIGN KEY (`professional_id`) REFERENCES `professionals`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders`
    ADD CONSTRAINT `fk_orders_representative`
    FOREIGN KEY (`representative_id`) REFERENCES `representatives`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_items`
    ADD CONSTRAINT `fk_order_items_order`
    FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;
