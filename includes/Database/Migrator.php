<?php

namespace ProductPriceManager\Database;

defined( 'ABSPATH' ) || exit;

final class Migrator {
    private const VERSION = '1.4.0';

    public static function activate(): void {
        self::migrate();
    }

    public static function maybe_upgrade(): void {
        if ( self::VERSION !== get_option( 'ppm_db_version' ) ) {
            self::migrate();
        }
    }

    private static function migrate(): void {
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';

        $charset  = $wpdb->get_charset_collate();
        $sessions = $wpdb->prefix . 'ppm_sessions';
        $rows     = $wpdb->prefix . 'ppm_rows';
        $batches  = $wpdb->prefix . 'ppm_batches';
        $audit    = $wpdb->prefix . 'ppm_audit_items';

        dbDelta( "CREATE TABLE {$sessions} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            user_id bigint(20) unsigned NOT NULL,
            profile_id varchar(100) NOT NULL,
            manufacturer varchar(100) NOT NULL,
            matching_mode varchar(20) NOT NULL DEFAULT 'sku',
            source_filename varchar(255) NOT NULL,
            source_hash char(64) NOT NULL,
            source_date date NULL,
            exchange_rates longtext NULL,
            status varchar(30) NOT NULL DEFAULT 'draft',
            total_rows int unsigned NOT NULL DEFAULT 0,
            created_at datetime NOT NULL,
            updated_at datetime NOT NULL,
            PRIMARY KEY  (id),
            KEY user_status (user_id,status),
            KEY source_hash (source_hash)
        ) {$charset};" );

        dbDelta( "CREATE TABLE {$rows} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            session_id bigint(20) unsigned NOT NULL,
            source_row int unsigned NOT NULL,
            sku varchar(191) NOT NULL DEFAULT '',
            source_name text NULL,
            source_price decimal(20,6) NULL,
            currency char(3) NOT NULL DEFAULT 'TRY',
            product_id bigint(20) unsigned NULL,
            product_name text NULL,
            product_brand varchar(191) NULL,
            brand_status varchar(20) NOT NULL DEFAULT 'unknown',
            product_type varchar(30) NULL,
            current_regular decimal(20,6) NULL,
            current_sale decimal(20,6) NULL,
            proposed_regular decimal(20,6) NULL,
            proposed_sale decimal(20,6) NULL,
            automatic_sale decimal(20,6) NULL,
            manual_entry tinyint(1) NOT NULL DEFAULT 0,
            eligible tinyint(1) NOT NULL DEFAULT 0,
            selected tinyint(1) NOT NULL DEFAULT 0,
            status varchar(30) NOT NULL,
            validation_message text NULL,
            last_updated_at datetime NULL,
            draft_updated_at datetime NULL,
            PRIMARY KEY  (id),
            UNIQUE KEY session_source (session_id,source_row),
            KEY session_status (session_id,status),
            KEY session_sku (session_id,sku)
        ) {$charset};" );

        dbDelta( "CREATE TABLE {$batches} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            session_id bigint(20) unsigned NOT NULL,
            user_id bigint(20) unsigned NOT NULL,
            user_name varchar(191) NOT NULL,
            operation varchar(20) NOT NULL DEFAULT 'update',
            status varchar(30) NOT NULL,
            selected_count int unsigned NOT NULL DEFAULT 0,
            success_count int unsigned NOT NULL DEFAULT 0,
            failure_count int unsigned NOT NULL DEFAULT 0,
            created_at datetime NOT NULL,
            completed_at datetime NULL,
            PRIMARY KEY  (id),
            KEY session_id (session_id),
            KEY created_at (created_at)
        ) {$charset};" );

        dbDelta( "CREATE TABLE {$audit} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            batch_id bigint(20) unsigned NOT NULL,
            session_id bigint(20) unsigned NOT NULL,
            user_id bigint(20) unsigned NOT NULL,
            user_name varchar(191) NOT NULL,
            occurred_at_utc datetime NOT NULL,
            product_id bigint(20) unsigned NOT NULL,
            sku varchar(191) NOT NULL,
            product_name text NOT NULL,
            brand varchar(191) NULL,
            profile_id varchar(100) NOT NULL,
            manufacturer varchar(100) NOT NULL,
            source_filename varchar(255) NOT NULL,
            source_hash char(64) NOT NULL,
            source_date date NULL,
            source_price decimal(20,6) NULL,
            currency char(3) NULL,
            exchange_rate decimal(20,8) NULL,
            old_regular decimal(20,6) NULL,
            old_sale decimal(20,6) NULL,
            new_regular decimal(20,6) NULL,
            new_sale decimal(20,6) NULL,
            operation varchar(20) NOT NULL DEFAULT 'update',
            status varchar(20) NOT NULL,
            error_details text NULL,
            PRIMARY KEY  (id),
            KEY batch_id (batch_id),
            KEY product_id (product_id),
            KEY sku (sku)
        ) {$charset};" );

        if ( version_compare( (string) get_option('ppm_db_version', '0'), '1.2.0', '<' ) ) {
            \ProductPriceManager\Pricing\SaleSuggestion::upgrade_drafts();
        }
        if ( version_compare( (string) get_option('ppm_db_version', '0'), '1.3.0', '<' ) ) {
            \ProductPriceManager\Pricing\SaleSuggestion::backfill_automatic();
        }
        update_option( 'ppm_db_version', self::VERSION, false );
    }
}
