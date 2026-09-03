<?php
namespace ProductPriceManager\Pricing;

final class SaleSuggestion {
    public static function calculate( float $regular, float $sale, ?float $proposed ): float {
        // No valid existing discount: do not invent a discount ratio.
        if ( $regular <= 0 || $sale <= 0 || $sale >= $regular || null === $proposed || $proposed <= 0 ) { return $sale; }
        $rounded = round( $proposed * ( $sale / $regular ), 0, PHP_ROUND_HALF_UP );
        // A rounded sale at/above list price is not a valid discount; zero means no sale.
        return $rounded < $proposed ? $rounded : 0.0;
    }

    public static function upgrade_drafts(): void {
        global $wpdb;
        // Preserve manual edits, completed/deleted sessions and any session with update history.
        $result = $wpdb->query( "UPDATE {$wpdb->prefix}ppm_rows r
            INNER JOIN {$wpdb->prefix}ppm_sessions s ON s.id=r.session_id
            SET r.proposed_sale=CASE WHEN ROUND(r.proposed_regular*r.current_sale/r.current_regular,0)<r.proposed_regular
                THEN ROUND(r.proposed_regular*r.current_sale/r.current_regular,0) ELSE 0 END
            WHERE s.status='draft' AND r.eligible=1 AND r.draft_updated_at IS NULL
                AND r.proposed_sale=r.current_sale AND r.current_regular>0
                AND r.current_sale>0 AND r.current_sale<r.current_regular AND r.proposed_regular>0
                AND NOT EXISTS (SELECT 1 FROM {$wpdb->prefix}ppm_batches b WHERE b.session_id=s.id)" );
        if ( false === $result ) { throw new \RuntimeException('Eski taslak fiyat önerileri güncellenemedi.'); }
    }

    public static function backfill_automatic(): void {
        global $wpdb;
        $result = $wpdb->query( "UPDATE {$wpdb->prefix}ppm_rows SET automatic_sale=CASE
            WHEN current_regular>0 AND current_sale>0 AND current_sale<current_regular AND proposed_regular>0
            THEN CASE WHEN ROUND(proposed_regular*current_sale/current_regular,0)<proposed_regular
                THEN ROUND(proposed_regular*current_sale/current_regular,0) ELSE 0 END
            ELSE current_sale END WHERE automatic_sale IS NULL" );
        if ( false === $result ) { throw new \RuntimeException('Otomatik indirimli fiyat önerileri hazırlanamadı.'); }
    }
}
