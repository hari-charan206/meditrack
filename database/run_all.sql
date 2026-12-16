-- run_all.sql
-- Builds the whole MediTrack database from scratch, in dependency order.
--
--   psql -h 127.0.0.1 -p 5433 -U postgres -f database/run_all.sql
--
-- ON_ERROR_STOP is set: the build stops at the first failing file instead of
-- leaving a half-built schema.

\set ON_ERROR_STOP on
\timing off

\echo '=== 00 setup ==='
\ir 00_setup/001_create_database.sql
\c meditrack
\ir 00_setup/002_extensions.sql
\ir 00_setup/003_schemas_and_types.sql

\echo '=== 01 tables ==='
\ir 01_tables/010_auth_tables.sql
\ir 01_tables/020_master_data_tables.sql
\ir 01_tables/030_supplier_tables.sql
\ir 01_tables/040_inventory_tables.sql
\ir 01_tables/050_purchase_tables.sql
\ir 01_tables/060_sales_tables.sql
\ir 01_tables/070_prescription_tables.sql
\ir 01_tables/080_safety_tables.sql
\ir 01_tables/090_alert_tables.sql
\ir 01_tables/100_audit_tables.sql

\echo '=== 02 constraints, indexes, partitions ==='
\ir 02_constraints_indexes/110_constraints.sql
\ir 02_constraints_indexes/120_indexes.sql
\ir 02_constraints_indexes/130_partitions.sql

\echo '=== 03 views ==='
\ir 03_views/210_v_expiry_status.sql
\ir 03_views/220_v_stock_summary.sql
\ir 03_views/230_v_low_stock_reorder.sql
\ir 03_views/240_v_dead_and_slow_stock.sql
\ir 03_views/250_v_effective_permissions.sql
\ir 03_views/260_mv_daily_sales.sql
\ir 03_views/270_mv_abc_analysis.sql
\ir 03_views/280_mv_expiry_loss.sql

\echo '=== 04 functions and procedures ==='
\ir 04_functions_procedures/310_fn_fefo_allocate.sql
\ir 04_functions_procedures/320_sp_dispense_medicine.sql
\ir 04_functions_procedures/340_sp_create_purchase_order.sql
\ir 04_functions_procedures/350_sp_receive_goods.sql
\ir 04_functions_procedures/370_sp_write_off_expired.sql
\ir 04_functions_procedures/380_fn_check_interactions.sql
\ir 04_functions_procedures/390_fn_reorder_suggestions.sql
\ir 04_functions_procedures/400_fn_forecast_demand.sql
\ir 04_functions_procedures/410_fn_has_permission.sql
\ir 04_functions_procedures/420_sp_grant_permission.sql
\ir 04_functions_procedures/430_sp_revoke_permission.sql
\ir 04_functions_procedures/440_sp_manage_user.sql
\ir 04_functions_procedures/450_fn_invoice_number.sql

\echo '=== 05 triggers ==='
\ir 05_triggers/510_trg_stock_ledger.sql
\ir 05_triggers/520_trg_update_stock.sql
\ir 05_triggers/530_trg_block_expired_sale.sql
\ir 05_triggers/540_trg_prevent_negative_stock.sql
\ir 05_triggers/550_trg_enforce_access_limits.sql
\ir 05_triggers/560_trg_audit_log.sql
\ir 05_triggers/570_trg_permission_change_log.sql
\ir 05_triggers/580_trg_protect_last_admin.sql
\ir 05_triggers/590_trg_alert_notify.sql
\ir 05_triggers/600_trg_updated_at.sql

\echo '=== 06 security ==='
\ir 06_security/610_db_roles_and_grants.sql
\ir 06_security/620_row_level_security.sql
\ir 06_security/630_column_privileges.sql

\echo '=== 07 scheduled jobs ==='
\ir 07_scheduled_jobs/710_job_daily_expiry_scan.sql
\ir 07_scheduled_jobs/720_job_low_stock_check.sql
\ir 07_scheduled_jobs/730_job_refresh_materialized_views.sql
\ir 07_scheduled_jobs/740_job_expire_temporary_access.sql
\ir 07_scheduled_jobs/750_job_cleanup_sessions.sql

\echo '=== 08 seed data ==='
\ir 08_seed_data/810_seed_roles_permissions.sql
\ir 08_seed_data/820_seed_master_data.sql
\ir 08_seed_data/830_seed_medicines_batches.sql
\ir 08_seed_data/840_seed_interactions.sql
\ir 08_seed_data/850_seed_demo_users.sql
\ir 08_seed_data/860_seed_operations.sql

\echo '=== 09 analytics views ==='
\ir 09_analytics_queries/910_sales_rollup_report.sql
\ir 09_analytics_queries/920_demand_trend_report.sql
\ir 09_analytics_queries/930_fefo_compliance_audit.sql
\ir 09_analytics_queries/940_expiry_loss_report.sql
\ir 09_analytics_queries/950_supplier_performance_report.sql
\ir 09_analytics_queries/960_stock_turnover_report.sql
\ir 09_analytics_queries/970_category_tree_report.sql

\echo '=== MediTrack database built ==='
