-- BioFlovit — solicitações do profissional (amostra e bolsa de congresso).
-- Escrita à mão contra prisma/schema.prisma, no formato da migration inicial.
-- NÃO APLICADA: aplicar exige autorização explícita do Sudo.

-- professional_requests: solicitação do profissional — amostra (SAMPLE:
-- product_name/quantity/notes) ou bolsa de congresso (CONGRESS:
-- event_name/event_date/event_location/requested_amount_cents em centavos
-- inteiros/justification). Nasce PENDING; reviewed_by_id/reviewed_at/
-- review_note guardam a revisão, que é somente do admin (representante não
-- acessa). representative_id é snapshot histórico do vínculo, não acesso.
-- Índices: próprias do profissional por data, por representante/status e
-- fila do admin por status/tipo. Depende de professionals/representatives/
-- users da migration inicial.
-- CreateTable
CREATE TABLE `professional_requests` (
    `id` VARCHAR(36) NOT NULL,
    `professional_id` VARCHAR(36) NOT NULL,
    `representative_id` VARCHAR(36) NOT NULL,
    `type` ENUM('SAMPLE', 'CONGRESS') NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'FULFILLED') NOT NULL DEFAULT 'PENDING',
    `product_name` VARCHAR(200) NULL,
    `quantity` INTEGER NULL,
    `notes` VARCHAR(1000) NULL,
    `event_name` VARCHAR(200) NULL,
    `event_date` DATE NULL,
    `event_location` VARCHAR(200) NULL,
    `requested_amount_cents` INTEGER NULL,
    `justification` VARCHAR(2000) NULL,
    `review_note` VARCHAR(1000) NULL,
    `reviewed_by_id` VARCHAR(36) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_requests_professional_created`(`professional_id`, `created_at`),
    INDEX `idx_requests_representative_status`(`representative_id`, `status`),
    INDEX `idx_requests_status_type`(`status`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- FKs: profissional e representante com RESTRICT (solicitação é histórico,
-- não some com o cadastro); revisor com SET NULL (apagar o admin não apaga
-- a solicitação nem a decisão registrada).
-- AddForeignKey
ALTER TABLE `professional_requests` ADD CONSTRAINT `fk_requests_professional` FOREIGN KEY (`professional_id`) REFERENCES `professionals`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `professional_requests` ADD CONSTRAINT `fk_requests_representative` FOREIGN KEY (`representative_id`) REFERENCES `representatives`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `professional_requests` ADD CONSTRAINT `fk_requests_reviewer` FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
