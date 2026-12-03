
INSERT INTO public.company_settings (id, company_name, abn, email, phone, address, website, bank_details, quote_terms)
VALUES (1, 'CurtainFlow Interiors', '51 824 753 556', 'hello@curtainflow.com.au', '(02) 9555 0142', '18 Harbour Street, Sydney NSW 2000', 'www.curtainflow.com.au',
 'Commonwealth Bank · BSB 062-000 · Acc 1234 5678', '50% deposit required to confirm the order. Balance due on installation. Custom-made products are non-refundable.');

INSERT INTO public.suppliers (id, name, contact_person, email, phone, address, lead_time_days) VALUES
 ('5a000000-0000-4000-8000-000000000001','Warwick Fabrics','Hannah Lee','orders@warwick.example.com','(03) 9555 1201','Melbourne VIC',10),
 ('5a000000-0000-4000-8000-000000000002','Wilson Fabrics','Marcus Grant','trade@wilson.example.com','(02) 9555 3380','Alexandria NSW',14),
 ('5a000000-0000-4000-8000-000000000003','Silent Gliss','Priya Nair','sales@silentgliss.example.com','(02) 9555 7720','Wetherill Park NSW',7),
 ('5a000000-0000-4000-8000-000000000004','Luxaflex Trade','Tom Hughes','trade@luxaflex.example.com','1300 555 019','Sydney NSW',21),
 ('5a000000-0000-4000-8000-000000000005','Rowley Hardware','Ella Brooks','info@rowley.example.com','(07) 3555 4410','Brisbane QLD',5);

INSERT INTO public.products (id, name, sku, category, supplier_id, color, pricing_method, unit_price, stock_qty, reorder_level) VALUES
 ('9b000000-0000-4000-8000-000000000001','Linen Look Sheer','FAB-SHR-001','fabric','5a000000-0000-4000-8000-000000000001','Ivory','sqm',48.00,120,30),
 ('9b000000-0000-4000-8000-000000000002','Blockout Velvet','FAB-BLK-002','fabric','5a000000-0000-4000-8000-000000000002','Charcoal','sqm',72.00,64,25),
 ('9b000000-0000-4000-8000-000000000003','Belgian Linen','FAB-LIN-003','fabric','5a000000-0000-4000-8000-000000000001','Natural','sqm',95.00,18,20),
 ('9b000000-0000-4000-8000-000000000004','Thermal Dimout','FAB-DIM-004','fabric','5a000000-0000-4000-8000-000000000002','Stone','sqm',58.00,90,30),
 ('9b000000-0000-4000-8000-000000000005','Roller Blind - Blockout','BLD-ROL-005','blind','5a000000-0000-4000-8000-000000000004','White','sqm',110.00,40,10),
 ('9b000000-0000-4000-8000-000000000006','Roman Blind','BLD-ROM-006','blind','5a000000-0000-4000-8000-000000000004','Oatmeal','sqm',145.00,22,8),
 ('9b000000-0000-4000-8000-000000000007','Venetian Timber Blind','BLD-VEN-007','blind','5a000000-0000-4000-8000-000000000004','Walnut','sqm',165.00,12,6),
 ('9b000000-0000-4000-8000-000000000008','Motorised Track','TRK-MOT-008','track','5a000000-0000-4000-8000-000000000003','Silver','unit',420.00,15,5),
 ('9b000000-0000-4000-8000-000000000009','S-Fold Track System','TRK-SFD-009','track','5a000000-0000-4000-8000-000000000003','White','unit',185.00,34,10),
 ('9b000000-0000-4000-8000-000000000010','Brass Tieback Set','ACC-TIE-010','accessory','5a000000-0000-4000-8000-000000000005','Brass','unit',38.00,80,20),
 ('9b000000-0000-4000-8000-000000000011','Installation Labour','SRV-INS-011','service',NULL,NULL,'unit',85.00,0,0),
 ('9b000000-0000-4000-8000-000000000012','Smart Hub Controller','ACC-HUB-012','accessory','5a000000-0000-4000-8000-000000000003','Black','unit',260.00,4,5);

INSERT INTO public.customers (id, full_name, email, phone, address, suburb, state, postcode, customer_type, notes, created_at) VALUES
 ('c0000000-0000-4000-8000-000000000001','Olivia Bennett','olivia.bennett@example.com','0412 555 101','12 Wattle Ave','Mosman','NSW','2088','residential','Prefers neutral tones', now() - interval '150 days'),
 ('c0000000-0000-4000-8000-000000000002','James Whitfield','james.w@example.com','0423 555 202','45 Ocean Rd','Bondi','NSW','2026','residential',NULL, now() - interval '130 days'),
 ('c0000000-0000-4000-8000-000000000003','Harbourview Hotel','facilities@harbourview.example.com','(02) 9555 8800','1 Circular Quay','Sydney','NSW','2000','commercial','32 rooms refurbishment', now() - interval '120 days'),
 ('c0000000-0000-4000-8000-000000000004','Sophie Nguyen','sophie.nguyen@example.com','0434 555 303','8 Banksia St','Paddington','NSW','2021','residential',NULL, now() - interval '95 days'),
 ('c0000000-0000-4000-8000-000000000005','Liam O''Connor','liam.oc@example.com','0445 555 404','27 Grevillea Cres','Manly','NSW','2095','residential','Has two dogs - prefers blockout', now() - interval '80 days'),
 ('c0000000-0000-4000-8000-000000000006','Greenleaf Dental','admin@greenleaf.example.com','(02) 9555 4040','210 Pacific Hwy','Chatswood','NSW','2067','commercial',NULL, now() - interval '62 days'),
 ('c0000000-0000-4000-8000-000000000007','Charlotte Davies','charlotte.d@example.com','0456 555 505','3 Jacaranda Lane','Balmain','NSW','2041','residential',NULL, now() - interval '45 days'),
 ('c0000000-0000-4000-8000-000000000008','Noah Patel','noah.patel@example.com','0467 555 606','91 Kurrajong Rd','Parramatta','NSW','2150','residential',NULL, now() - interval '30 days'),
 ('c0000000-0000-4000-8000-000000000009','Ava Thompson','ava.t@example.com','0478 555 707','16 Bottlebrush Dr','Cronulla','NSW','2230','residential',NULL, now() - interval '18 days'),
 ('c0000000-0000-4000-8000-000000000010','Summit Offices','ops@summitoffices.example.com','(02) 9555 9090','77 King St','Sydney','NSW','2000','commercial','Level 4-6 fitout', now() - interval '7 days');

INSERT INTO public.enquiries (id, customer_id, source, product_interest, status, priority, follow_up_date, notes, created_at) VALUES
 ('e0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','website','Sheer curtains','won','medium',NULL,'Living + dining', now() - interval '148 days'),
 ('e0000000-0000-4000-8000-000000000002','c0000000-0000-4000-8000-000000000002','referral','Blockout curtains','won','high',NULL,NULL, now() - interval '128 days'),
 ('e0000000-0000-4000-8000-000000000003','c0000000-0000-4000-8000-000000000003','phone','Motorised curtains','won','high',NULL,'Commercial tender', now() - interval '118 days'),
 ('e0000000-0000-4000-8000-000000000004','c0000000-0000-4000-8000-000000000004','showroom','Roman blinds','won','medium',NULL,NULL, now() - interval '92 days'),
 ('e0000000-0000-4000-8000-000000000005','c0000000-0000-4000-8000-000000000005','facebook','Roller blinds','quoted','medium',current_date + 2,NULL, now() - interval '78 days'),
 ('e0000000-0000-4000-8000-000000000006','c0000000-0000-4000-8000-000000000006','google','Venetian blinds','won','low',NULL,NULL, now() - interval '60 days'),
 ('e0000000-0000-4000-8000-000000000007','c0000000-0000-4000-8000-000000000007','instagram','Linen curtains','measure_booked','medium',current_date + 1,NULL, now() - interval '40 days'),
 ('e0000000-0000-4000-8000-000000000008','c0000000-0000-4000-8000-000000000008','website','S-Fold curtains','contacted','medium',current_date,NULL, now() - interval '25 days'),
 ('e0000000-0000-4000-8000-000000000009','c0000000-0000-4000-8000-000000000009','referral','Thermal curtains','new','high',current_date + 3,NULL, now() - interval '5 days'),
 ('e0000000-0000-4000-8000-000000000010','c0000000-0000-4000-8000-000000000010','phone','Office roller blinds','new','high',current_date + 1,'3 floors', now() - interval '2 days'),
 ('e0000000-0000-4000-8000-000000000011','c0000000-0000-4000-8000-000000000002','website','Bedroom sheers','lost','low',NULL,'Went with competitor', now() - interval '50 days');

INSERT INTO public.measurements (customer_id, enquiry_id, room, window_name, width_mm, drop_mm, mount_type, control_side, scheduled_date, status, notes) VALUES
 ('c0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','Living Room','Main window',2400,2600,'outside','left',current_date - 140,'completed',NULL),
 ('c0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','Dining','Bay window',1800,2400,'outside','right',current_date - 140,'completed',NULL),
 ('c0000000-0000-4000-8000-000000000002','e0000000-0000-4000-8000-000000000002','Master Bedroom','Window 1',2100,2400,'outside','left',current_date - 120,'completed',NULL),
 ('c0000000-0000-4000-8000-000000000004','e0000000-0000-4000-8000-000000000004','Kitchen','Above sink',1200,1100,'inside','right',current_date - 88,'completed',NULL),
 ('c0000000-0000-4000-8000-000000000005','e0000000-0000-4000-8000-000000000005','Bedroom 2','Window',1500,1600,'inside','left',current_date - 72,'completed',NULL),
 ('c0000000-0000-4000-8000-000000000007','e0000000-0000-4000-8000-000000000007','Lounge','Sliding door',3200,2700,'outside','centre',current_date + 1,'scheduled','Call 30 mins before'),
 ('c0000000-0000-4000-8000-000000000008','e0000000-0000-4000-8000-000000000008','Living Room','Corner window',2800,2500,'outside','left',current_date + 4,'scheduled',NULL);

INSERT INTO public.quotations (id, customer_id, enquiry_id, status, issue_date, valid_until, discount_percent, tax_percent, notes, created_at) VALUES
 ('a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','accepted',current_date - 138,current_date - 108,5,10,NULL, now() - interval '138 days'),
 ('a0000000-0000-4000-8000-000000000002','c0000000-0000-4000-8000-000000000002','e0000000-0000-4000-8000-000000000002','accepted',current_date - 118,current_date - 88,0,10,NULL, now() - interval '118 days'),
 ('a0000000-0000-4000-8000-000000000003','c0000000-0000-4000-8000-000000000003','e0000000-0000-4000-8000-000000000003','accepted',current_date - 110,current_date - 80,10,10,'Commercial pricing applied', now() - interval '110 days'),
 ('a0000000-0000-4000-8000-000000000004','c0000000-0000-4000-8000-000000000004','e0000000-0000-4000-8000-000000000004','accepted',current_date - 85,current_date - 55,0,10,NULL, now() - interval '85 days'),
 ('a0000000-0000-4000-8000-000000000005','c0000000-0000-4000-8000-000000000005','e0000000-0000-4000-8000-000000000005','sent',current_date - 10,current_date + 20,0,10,NULL, now() - interval '10 days'),
 ('a0000000-0000-4000-8000-000000000006','c0000000-0000-4000-8000-000000000006','e0000000-0000-4000-8000-000000000006','accepted',current_date - 55,current_date - 25,5,10,NULL, now() - interval '55 days'),
 ('a0000000-0000-4000-8000-000000000007','c0000000-0000-4000-8000-000000000008','e0000000-0000-4000-8000-000000000008','draft',current_date - 1,current_date + 29,0,10,NULL, now() - interval '1 days');

INSERT INTO public.quotation_items (quotation_id, product_id, description, room, pricing_method, width_mm, drop_mm, fullness, quantity, unit_price, sort_order) VALUES
 ('a0000000-0000-4000-8000-000000000001','9b000000-0000-4000-8000-000000000001','Linen Look Sheer - Ivory','Living Room','sqm',2400,2600,2.2,1,48,1),
 ('a0000000-0000-4000-8000-000000000001','9b000000-0000-4000-8000-000000000001','Linen Look Sheer - Ivory','Dining','sqm',1800,2400,2.2,1,48,2),
 ('a0000000-0000-4000-8000-000000000001','9b000000-0000-4000-8000-000000000009','S-Fold Track System','Living + Dining','unit',0,0,1,2,185,3),
 ('a0000000-0000-4000-8000-000000000001','9b000000-0000-4000-8000-000000000011','Installation Labour',NULL,'unit',0,0,1,3,85,4),
 ('a0000000-0000-4000-8000-000000000002','9b000000-0000-4000-8000-000000000002','Blockout Velvet - Charcoal','Master Bedroom','sqm',2100,2400,2.0,1,72,1),
 ('a0000000-0000-4000-8000-000000000002','9b000000-0000-4000-8000-000000000010','Brass Tieback Set','Master Bedroom','unit',0,0,1,2,38,2),
 ('a0000000-0000-4000-8000-000000000002','9b000000-0000-4000-8000-000000000011','Installation Labour',NULL,'unit',0,0,1,2,85,3),
 ('a0000000-0000-4000-8000-000000000003','9b000000-0000-4000-8000-000000000004','Thermal Dimout - Stone','Guest rooms','sqm',2000,2500,2.0,32,58,1),
 ('a0000000-0000-4000-8000-000000000003','9b000000-0000-4000-8000-000000000008','Motorised Track','Guest rooms','unit',0,0,1,32,420,2),
 ('a0000000-0000-4000-8000-000000000004','9b000000-0000-4000-8000-000000000006','Roman Blind - Oatmeal','Kitchen','sqm',1200,1100,1,1,145,1),
 ('a0000000-0000-4000-8000-000000000004','9b000000-0000-4000-8000-000000000011','Installation Labour',NULL,'unit',0,0,1,1,85,2),
 ('a0000000-0000-4000-8000-000000000005','9b000000-0000-4000-8000-000000000005','Roller Blind - Blockout White','Bedroom 2','sqm',1500,1600,1,1,110,1),
 ('a0000000-0000-4000-8000-000000000005','9b000000-0000-4000-8000-000000000011','Installation Labour',NULL,'unit',0,0,1,1,85,2),
 ('a0000000-0000-4000-8000-000000000006','9b000000-0000-4000-8000-000000000007','Venetian Timber Blind - Walnut','Surgery rooms','sqm',1400,1500,1,6,165,1),
 ('a0000000-0000-4000-8000-000000000006','9b000000-0000-4000-8000-000000000011','Installation Labour',NULL,'unit',0,0,1,4,85,2),
 ('a0000000-0000-4000-8000-000000000007','9b000000-0000-4000-8000-000000000009','S-Fold Track System','Living Room','unit',0,0,1,1,185,1),
 ('a0000000-0000-4000-8000-000000000007','9b000000-0000-4000-8000-000000000001','Linen Look Sheer - Ivory','Living Room','sqm',2800,2500,2.2,1,48,2);

INSERT INTO public.orders (id, customer_id, quotation_id, status, order_date, expected_date, subtotal, tax_amount, total, created_at)
SELECT v.id, q.customer_id, q.id, v.status, v.odate, v.edate, q.subtotal - q.discount_amount, q.tax_amount, q.total, v.odate::timestamptz
FROM (VALUES
 ('0d000000-0000-4000-8000-000000000001'::uuid,'a0000000-0000-4000-8000-000000000001'::uuid,'completed',current_date - 130,current_date - 100),
 ('0d000000-0000-4000-8000-000000000002'::uuid,'a0000000-0000-4000-8000-000000000002'::uuid,'completed',current_date - 110,current_date - 85),
 ('0d000000-0000-4000-8000-000000000003'::uuid,'a0000000-0000-4000-8000-000000000003'::uuid,'in_production',current_date - 100,current_date + 10),
 ('0d000000-0000-4000-8000-000000000004'::uuid,'a0000000-0000-4000-8000-000000000004'::uuid,'installed',current_date - 80,current_date - 45),
 ('0d000000-0000-4000-8000-000000000005'::uuid,'a0000000-0000-4000-8000-000000000006'::uuid,'ready_for_install',current_date - 50,current_date + 3)
) AS v(id, qid, status, odate, edate)
JOIN public.quotations q ON q.id = v.qid;

INSERT INTO public.production_jobs (order_id, title, stage, priority, start_date, due_date, notes) VALUES
 ('0d000000-0000-4000-8000-000000000003','Thermal dimout curtains x32','sewing','high',current_date - 20,current_date + 5,'Batch 2 of 3'),
 ('0d000000-0000-4000-8000-000000000003','Motorised track assembly x32','fabric_ordered','high',current_date - 5,current_date + 8,NULL),
 ('0d000000-0000-4000-8000-000000000005','Walnut venetians x6','ready','medium',current_date - 30,current_date - 4,NULL),
 ('0d000000-0000-4000-8000-000000000004','Roman blind - kitchen','ready','low',current_date - 70,current_date - 55,NULL);

INSERT INTO public.installations (order_id, scheduled_date, time_slot, status, address, notes) VALUES
 ('0d000000-0000-4000-8000-000000000001',current_date - 102,'morning','completed','12 Wattle Ave, Mosman NSW 2088',NULL),
 ('0d000000-0000-4000-8000-000000000002',current_date - 86,'afternoon','completed','45 Ocean Rd, Bondi NSW 2026',NULL),
 ('0d000000-0000-4000-8000-000000000004',current_date - 46,'morning','completed','8 Banksia St, Paddington NSW 2021',NULL),
 ('0d000000-0000-4000-8000-000000000005',current_date + 3,'morning','scheduled','210 Pacific Hwy, Chatswood NSW 2067','After-hours access via loading dock');

INSERT INTO public.invoices (id, customer_id, order_id, issue_date, due_date, subtotal, tax_amount, total, created_at)
SELECT v.id, o.customer_id, o.id, v.idate, v.ddate, o.subtotal, o.tax_amount, o.total, v.idate::timestamptz
FROM (VALUES
 ('1e000000-0000-4000-8000-000000000001'::uuid,'0d000000-0000-4000-8000-000000000001'::uuid,current_date - 128,current_date - 114),
 ('1e000000-0000-4000-8000-000000000002'::uuid,'0d000000-0000-4000-8000-000000000002'::uuid,current_date - 108,current_date - 94),
 ('1e000000-0000-4000-8000-000000000003'::uuid,'0d000000-0000-4000-8000-000000000003'::uuid,current_date - 98,current_date - 84),
 ('1e000000-0000-4000-8000-000000000004'::uuid,'0d000000-0000-4000-8000-000000000004'::uuid,current_date - 44,current_date - 30),
 ('1e000000-0000-4000-8000-000000000005'::uuid,'0d000000-0000-4000-8000-000000000005'::uuid,current_date - 48,current_date + 7)
) AS v(id, oid, idate, ddate)
JOIN public.orders o ON o.id = v.oid;

INSERT INTO public.payments (invoice_id, amount, method, paid_on, reference)
SELECT i.id, ROUND(i.total * v.pct, 2), v.method, current_date - v.days, v.ref
FROM (VALUES
 ('1e000000-0000-4000-8000-000000000001'::uuid, 1.0, 'bank_transfer', 120, 'EFT-88211'),
 ('1e000000-0000-4000-8000-000000000002'::uuid, 1.0, 'card', 100, 'VISA-4421'),
 ('1e000000-0000-4000-8000-000000000003'::uuid, 0.5, 'bank_transfer', 95, 'Deposit 50%'),
 ('1e000000-0000-4000-8000-000000000003'::uuid, 0.2, 'bank_transfer', 20, 'Progress claim'),
 ('1e000000-0000-4000-8000-000000000004'::uuid, 1.0, 'cash', 40, 'Paid on install'),
 ('1e000000-0000-4000-8000-000000000005'::uuid, 0.5, 'card', 45, 'Deposit')
) AS v(iid, pct, method, days, ref)
JOIN public.invoices i ON i.id = v.iid;

INSERT INTO public.notifications (title, message, type, link, created_at) VALUES
 ('Low stock: Belgian Linen', 'Stock is below the reorder level (18 of 20 sqm).', 'stock', '/products', now() - interval '3 hours'),
 ('Installation coming up', 'Greenleaf Dental installation is scheduled in 3 days.', 'installation', '/installations', now() - interval '1 hours');
