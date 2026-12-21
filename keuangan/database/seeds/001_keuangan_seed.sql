-- 001_keuangan_seed.sql
INSERT INTO finance.fee_components (code, name, default_amount)
VALUES
    ('UKT_KELOMPOK_3', 'Uang Kuliah Tunggal Kelompok 3', 4500000),
    ('PMB_FORM_S1', 'Formulir Pendaftaran S1', 350000),
    ('WISUDA_S1', 'Biaya Wisuda dan Ijazah', 1500000);

INSERT INTO finance.invoices (invoice_number, external_student_nim, customer_name, semester_code, invoice_kind, total_amount, paid_amount, status, due_at)
VALUES
    ('INV-20261-0001', '2026101001', 'Siti Aminah', '20261', 'UKT_SPP', 4500000, 0, 'UNPAID', NOW() + INTERVAL '14 days');
