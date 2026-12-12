-- ═══════════════════════════════════════════════════════════════════════════════
-- NOREN SHIPMENT & LOGISTICS MANAGEMENT PORTAL - DATABASE SCHEMA
-- Migration: 010_create_shipment_portal_tables.sql
-- Description: Complete database schema for enterprise shipment management
-- ═══════════════════════════════════════════════════════════════════════════════


-- ─── 3. COURIER PARTNERS (Courier service providers) ───────────────────────────
CREATE TABLE IF NOT EXISTS src_courier_partners (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    display_name VARCHAR(150),
    logo_url TEXT,
    
    -- Configuration
    courier_code VARCHAR(50) UNIQUE,
    integration_type VARCHAR(30) CHECK (integration_type IN ('api','manual','webhook','ftp')),
    is_active BOOLEAN DEFAULT TRUE,
    is_cod_available BOOLEAN DEFAULT TRUE,
    is_prepaid_available BOOLEAN DEFAULT TRUE,
    is_international BOOLEAN DEFAULT FALSE,
    
    -- API Configuration (stored securely in backend env vars, referenced by key)
    api_key_ref VARCHAR(100), -- Reference to env variable
    api_endpoint TEXT,
    api_version VARCHAR(20),
    
    -- Service Details
    min_weight DECIMAL(10,3),
    max_weight DECIMAL(10,3),
    supported_services JSONB, -- Array of service types
    coverage_pincodes JSONB, -- Array or reference to file
    
    -- Pricing
    base_rate DECIMAL(10,2),
    rate_per_kg DECIMAL(10,2),
    cod_charges_percent DECIMAL(5,2),
    cod_charges_flat DECIMAL(10,2),
    fuel_surcharge_percent DECIMAL(5,2),
    
    -- Operational Details
    pickup_cutoff_time TIME,
    avg_delivery_days INTEGER,
    sla_hours INTEGER,
    
    -- Contact
    support_email VARCHAR(150),
    support_phone VARCHAR(30),
    contact_person VARCHAR(100),
    
    -- Performance Metrics (calculated)
    total_shipments INTEGER DEFAULT 0,
    delivered_shipments INTEGER DEFAULT 0,
    failed_deliveries INTEGER DEFAULT 0,
    rto_shipments INTEGER DEFAULT 0,
    avg_delivery_time_hours DECIMAL(10,2),
    success_rate DECIMAL(5,2),
    
    -- Status
    last_api_check TIMESTAMP,
    api_status VARCHAR(20) DEFAULT 'unknown',
    
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_courier_partners_slug ON src_courier_partners(slug);
CREATE INDEX IF NOT EXISTS idx_courier_partners_active ON src_courier_partners(is_active);


-- ─── 8. DISPATCH MANIFESTS (Batch dispatch records) ───────────────────────────
CREATE TABLE IF NOT EXISTS src_dispatch_manifests (
    id SERIAL PRIMARY KEY,
    manifest_id VARCHAR(50) UNIQUE NOT NULL,
    warehouse_id INTEGER REFERENCES src_warehouses(id) ON DELETE RESTRICT NOT NULL,
    courier_partner_id INTEGER REFERENCES src_courier_partners(id) ON DELETE RESTRICT NOT NULL,
    
    -- Manifest Details
    manifest_date DATE NOT NULL,
    pickup_date DATE,
    pickup_time_slot VARCHAR(50),
    
    -- Counts
    total_shipments INTEGER DEFAULT 0,
    total_packages INTEGER DEFAULT 0,
    total_weight DECIMAL(10,3),
    total_cod_amount DECIMAL(10,2) DEFAULT 0,
    
    -- Status
    status VARCHAR(30) DEFAULT 'draft' CHECK (status IN ('draft','ready','scheduled','picked_up','closed','cancelled')),
    
    -- Courier Details
    courier_manifest_id VARCHAR(100),
    pickup_request_id VARCHAR(100),
    pickup_scheduled_at TIMESTAMP,
    
    -- Staff
    created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL NOT NULL,
    closed_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    
    -- Documents
    manifest_document_url TEXT,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    scheduled_at TIMESTAMP,
    picked_up_at TIMESTAMP,
    closed_at TIMESTAMP,
    
    -- Notes
    dispatch_notes TEXT,
    pickup_instructions TEXT
);

CREATE INDEX IF NOT EXISTS idx_dispatch_manifests_warehouse ON src_dispatch_manifests(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_dispatch_manifests_courier ON src_dispatch_manifests(courier_partner_id);
CREATE INDEX IF NOT EXISTS idx_dispatch_manifests_date ON src_dispatch_manifests(manifest_date DESC);
CREATE INDEX IF NOT EXISTS idx_dispatch_manifests_status ON src_dispatch_manifests(status);

-- ─── 1. SHIPMENTS (Core shipment records) ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS src_shipments (
    id SERIAL PRIMARY KEY,
    shipment_id VARCHAR(50) UNIQUE NOT NULL,
    order_id INTEGER REFERENCES src_orders(id) ON DELETE RESTRICT NOT NULL,
    business_id INTEGER REFERENCES src_businesses(id) ON DELETE RESTRICT,
    warehouse_id INTEGER REFERENCES src_warehouses(id) ON DELETE SET NULL,
    
    -- Shipment Details
    shipment_type VARCHAR(20) DEFAULT 'forward' CHECK (shipment_type IN ('forward','return','replacement','exchange')),
    shipment_method VARCHAR(30) DEFAULT 'standard' CHECK (shipment_method IN ('standard','express','same_day','international')),
    payment_method VARCHAR(20) DEFAULT 'prepaid' CHECK (payment_method IN ('prepaid','cod')),
    cod_amount DECIMAL(10,2) DEFAULT 0,
    
    -- Courier Information
    courier_partner_id INTEGER REFERENCES src_courier_partners(id) ON DELETE SET NULL,
    courier_name VARCHAR(100),
    courier_service VARCHAR(100),
    tracking_number VARCHAR(100) UNIQUE,
    manifest_id INTEGER REFERENCES src_dispatch_manifests(id) ON DELETE SET NULL,
    
    -- Package Details
    weight DECIMAL(10,3), -- in kg
    length DECIMAL(10,2), -- in cm
    width DECIMAL(10,2),
    height DECIMAL(10,2),
    volumetric_weight DECIMAL(10,3),
    number_of_packages INTEGER DEFAULT 1,
    package_description TEXT,
    
    -- Addresses
    pickup_address_id INTEGER REFERENCES src_addresses(id) ON DELETE SET NULL,
    delivery_address_id INTEGER REFERENCES src_addresses(id) ON DELETE SET NULL,
    pickup_address JSONB, -- Full address snapshot
    delivery_address JSONB, -- Full address snapshot
    
    -- Pricing
    declared_value DECIMAL(10,2),
    shipping_charges DECIMAL(10,2),
    cod_charges DECIMAL(10,2) DEFAULT 0,
    insurance_charges DECIMAL(10,2) DEFAULT 0,
    tax_amount DECIMAL(10,2) DEFAULT 0,
    total_charges DECIMAL(10,2),
    
    -- Status & Timeline
    status VARCHAR(50) DEFAULT 'pending' NOT NULL,
    shipment_stage VARCHAR(50) DEFAULT 'created',
    
    -- Dates
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    packed_at TIMESTAMP,
    manifested_at TIMESTAMP,
    picked_up_at TIMESTAMP,
    shipped_at TIMESTAMP,
    out_for_delivery_at TIMESTAMP,
    delivered_at TIMESTAMP,
    cancelled_at TIMESTAMP,
    rto_initiated_at TIMESTAMP,
    rto_delivered_at TIMESTAMP,
    estimated_delivery_date DATE,
    
    -- Additional Information
    priority VARCHAR(20) DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
    is_fragile BOOLEAN DEFAULT FALSE,
    requires_signature BOOLEAN DEFAULT FALSE,
    is_dangerous_goods BOOLEAN DEFAULT FALSE,
    special_instructions TEXT,
    internal_notes TEXT,
    customer_notes TEXT,
    cancellation_reason TEXT,
    
    -- Staff Assignment
    assigned_packer_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    assigned_dispatcher_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    assigned_delivery_person_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    
    -- Documents
    label_url TEXT,
    invoice_url TEXT,
    manifest_url TEXT,
    pod_url TEXT, -- Proof of delivery
    
    -- Flags
    is_insured BOOLEAN DEFAULT FALSE,
    is_verified BOOLEAN DEFAULT FALSE,
    is_archived BOOLEAN DEFAULT FALSE,
    
    -- Tracking Sync
    last_tracking_sync TIMESTAMP,
    tracking_sync_count INTEGER DEFAULT 0,
    
    CONSTRAINT valid_cod CHECK (
        (payment_method = 'cod' AND cod_amount > 0) OR 
        (payment_method = 'prepaid' AND cod_amount = 0)
    )
);

CREATE INDEX IF NOT EXISTS idx_shipments_order ON src_shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_tracking ON src_shipments(tracking_number);
CREATE INDEX IF NOT EXISTS idx_shipments_status ON src_shipments(status);
CREATE INDEX IF NOT EXISTS idx_shipments_courier ON src_shipments(courier_partner_id);
CREATE INDEX IF NOT EXISTS idx_shipments_warehouse ON src_shipments(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_shipments_created ON src_shipments(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_shipment_id ON src_shipments(shipment_id);
CREATE INDEX IF NOT EXISTS idx_shipments_estimated_delivery ON src_shipments(estimated_delivery_date);

-- ─── 2. SHIPMENT ITEMS (Products in each shipment) ─────────────────────────────
CREATE TABLE IF NOT EXISTS src_shipment_items (
    id SERIAL PRIMARY KEY,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE NOT NULL,
    order_item_id INTEGER REFERENCES src_order_items(id) ON DELETE SET NULL,
    product_id INTEGER REFERENCES src_products(id) ON DELETE SET NULL,
    variant_id INTEGER REFERENCES src_product_variants(id) ON DELETE SET NULL,
    
    -- Product Details (snapshot)
    product_title VARCHAR(200),
    product_sku VARCHAR(100),
    variant_name VARCHAR(100),
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_price DECIMAL(10,2),
    total_price DECIMAL(10,2),
    tax_amount DECIMAL(10,2) DEFAULT 0,
    discount_amount DECIMAL(10,2) DEFAULT 0,
    
    -- Physical Details
    weight DECIMAL(10,3),
    hsn_code VARCHAR(20),
    
    -- Verification
    is_verified BOOLEAN DEFAULT FALSE,
    verified_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    verified_at TIMESTAMP,
    barcode_scanned BOOLEAN DEFAULT FALSE,
    
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shipment_items_shipment ON src_shipment_items(shipment_id);
CREATE INDEX IF NOT EXISTS idx_shipment_items_product ON src_shipment_items(product_id);
-- ─── 4. COURIER SERVICE CONFIGURATIONS ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS src_courier_service_configs (
    id SERIAL PRIMARY KEY,
    courier_partner_id INTEGER REFERENCES src_courier_partners(id) ON DELETE CASCADE NOT NULL,
    service_name VARCHAR(100) NOT NULL,
    service_code VARCHAR(50),
    service_type VARCHAR(50) CHECK (service_type IN ('standard','express','economy','premium','same_day','next_day','international')),
    
    -- Availability
    is_active BOOLEAN DEFAULT TRUE,
    is_cod_available BOOLEAN DEFAULT TRUE,
    
    -- Pricing
    base_rate DECIMAL(10,2),
    rate_per_kg DECIMAL(10,2),
    rate_per_km DECIMAL(10,2),
    min_charge DECIMAL(10,2),
    
    -- SLA
    expected_delivery_days INTEGER,
    sla_hours INTEGER,
    
    -- Weight Limits
    min_weight DECIMAL(10,3),
    max_weight DECIMAL(10,3),
    
    -- Dimension Limits
    max_length DECIMAL(10,2),
    max_width DECIMAL(10,2),
    max_height DECIMAL(10,2),
    
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    
    UNIQUE(courier_partner_id, service_code)
);

CREATE INDEX IF NOT EXISTS idx_courier_service_partner ON src_courier_service_configs(courier_partner_id);

-- ─── 5. SHIPMENT TRACKING EVENTS (Detailed tracking history) ──────────────────
CREATE TABLE IF NOT EXISTS src_shipment_tracking_events (
    id SERIAL PRIMARY KEY,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE NOT NULL,
    tracking_number VARCHAR(100),
    
    -- Event Details
    status VARCHAR(100) NOT NULL,
    status_code VARCHAR(50),
    normalized_status VARCHAR(50), -- Our internal status mapping
    description TEXT,
    location VARCHAR(200),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(20),
    country VARCHAR(100),
    
    -- Courier Details
    courier_remarks TEXT,
    scan_type VARCHAR(50),
    activity_code VARCHAR(50),
    
    -- Source
    event_source VARCHAR(30) DEFAULT 'courier_api' CHECK (event_source IN ('courier_api','webhook','manual','system')),
    raw_data JSONB, -- Store complete courier response
    
    -- Responsible Party
    updated_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    
    -- Timestamps
    event_timestamp TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    
    -- Deduplication
    event_hash VARCHAR(100),
    
    UNIQUE(shipment_id, event_hash)
);

CREATE INDEX IF NOT EXISTS idx_tracking_events_shipment ON src_shipment_tracking_events(shipment_id);
CREATE INDEX IF NOT EXISTS idx_tracking_events_tracking_number ON src_shipment_tracking_events(tracking_number);
CREATE INDEX IF NOT EXISTS idx_tracking_events_timestamp ON src_shipment_tracking_events(event_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_tracking_events_status ON src_shipment_tracking_events(normalized_status);

-- ─── 6. WAREHOUSE TASKS (Picking, Packing, QC tasks) ──────────────────────────
CREATE TABLE IF NOT EXISTS src_warehouse_tasks (
    id SERIAL PRIMARY KEY,
    warehouse_id INTEGER REFERENCES src_warehouses(id) ON DELETE RESTRICT NOT NULL,
    order_id INTEGER REFERENCES src_orders(id) ON DELETE RESTRICT NOT NULL,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE RESTRICT,
    
    -- Task Details
    task_type VARCHAR(30) NOT NULL CHECK (task_type IN ('picking','packing','qc','sorting','receiving','put_away')),
    task_code VARCHAR(50) UNIQUE NOT NULL,
    priority VARCHAR(20) DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
    
    -- Assignment
    assigned_to INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMP,
    assigned_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    
    -- Status
    status VARCHAR(30) DEFAULT 'pending' CHECK (status IN ('pending','assigned','in_progress','completed','cancelled','on_hold')),
    
    -- Task Data
    items_to_pick INTEGER,
    items_picked INTEGER DEFAULT 0,
    task_instructions TEXT,
    task_notes TEXT,
    
    -- Verification
    requires_verification BOOLEAN DEFAULT FALSE,
    is_verified BOOLEAN DEFAULT FALSE,
    verified_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    verified_at TIMESTAMP,
    
    -- Timestamps
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    
    -- Performance
    estimated_duration_minutes INTEGER,
    actual_duration_minutes INTEGER
);

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_warehouse ON src_warehouse_tasks(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_assigned ON src_warehouse_tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_status ON src_warehouse_tasks(status);
CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_shipment ON src_warehouse_tasks(shipment_id);

-- ─── 7. PACKING RECORDS (Detailed packing information) ─────────────────────────
CREATE TABLE IF NOT EXISTS src_packing_records (
    id SERIAL PRIMARY KEY,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE NOT NULL,
    warehouse_task_id INTEGER REFERENCES src_warehouse_tasks(id) ON DELETE SET NULL,
    
    -- Packing Details
    packing_code VARCHAR(50) UNIQUE NOT NULL,
    package_number INTEGER DEFAULT 1,
    total_packages INTEGER DEFAULT 1,
    
    -- Staff
    packed_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL NOT NULL,
    verified_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    
    -- Measurements
    actual_weight DECIMAL(10,3),
    length DECIMAL(10,2),
    width DECIMAL(10,2),
    height DECIMAL(10,2),
    
    -- Materials Used
    box_type VARCHAR(50),
    packing_materials JSONB, -- {tape: 2, bubble_wrap: 1, etc.}
    packing_cost DECIMAL(10,2),
    
    -- Quality Check
    is_quality_checked BOOLEAN DEFAULT FALSE,
    quality_check_passed BOOLEAN,
    quality_check_notes TEXT,
    
    -- Photos
    package_photos JSONB, -- Array of cloudinary URLs
    
    -- Timestamps
    packing_started_at TIMESTAMP,
    packing_completed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    
    -- Notes
    packing_notes TEXT,
    special_handling TEXT
);

CREATE INDEX IF NOT EXISTS idx_packing_records_shipment ON src_packing_records(shipment_id);
CREATE INDEX IF NOT EXISTS idx_packing_records_packed_by ON src_packing_records(packed_by);
-- ─── 9. DELIVERY ASSIGNMENTS (Assign shipments to delivery personnel) ─────────
CREATE TABLE IF NOT EXISTS src_delivery_assignments (
    id SERIAL PRIMARY KEY,
    assignment_id VARCHAR(50) UNIQUE NOT NULL,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE NOT NULL,
    
    -- Delivery Person
    delivery_person_id INTEGER REFERENCES src_users(id) ON DELETE RESTRICT NOT NULL,
    delivery_person_name VARCHAR(150),
    delivery_person_phone VARCHAR(30),
    
    -- Assignment Details
    assigned_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    assignment_date DATE DEFAULT CURRENT_DATE,
    expected_delivery_date DATE,
    
    -- Status
    status VARCHAR(30) DEFAULT 'assigned' CHECK (status IN ('assigned','in_transit','out_for_delivery','delivered','failed','returned')),
    
    -- Location Tracking
    current_latitude DECIMAL(10,8),
    current_longitude DECIMAL(11,8),
    last_location_update TIMESTAMP,
    
    -- Delivery Details
    delivery_attempts INTEGER DEFAULT 0,
    max_delivery_attempts INTEGER DEFAULT 3,
    
    -- Timestamps
    started_at TIMESTAMP,
    delivered_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    
    -- Notes
    delivery_instructions TEXT,
    assignment_notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_delivery_assignments_shipment ON src_delivery_assignments(shipment_id);
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_person ON src_delivery_assignments(delivery_person_id);
CREATE INDEX IF NOT EXISTS idx_delivery_assignments_status ON src_delivery_assignments(status);

-- ─── 10. DELIVERY ATTEMPTS (Track each delivery attempt) ──────────────────────
CREATE TABLE IF NOT EXISTS src_delivery_attempts (
    id SERIAL PRIMARY KEY,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE NOT NULL,
    delivery_assignment_id INTEGER REFERENCES src_delivery_assignments(id) ON DELETE CASCADE,
    
    -- Attempt Details
    attempt_number INTEGER NOT NULL,
    attempt_date DATE DEFAULT CURRENT_DATE,
    attempt_time TIME DEFAULT CURRENT_TIME,
    
    -- Status
    status VARCHAR(30) NOT NULL CHECK (status IN ('successful','failed','customer_unavailable','address_issue','refused','other')),
    failure_reason VARCHAR(200),
    failure_category VARCHAR(50),
    
    -- Delivery Person
    delivery_person_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    
    -- Customer Interaction
    customer_contacted BOOLEAN DEFAULT FALSE,
    customer_response TEXT,
    rescheduled_date DATE,
    
    -- Location
    latitude DECIMAL(10,8),
    longitude DECIMAL(11,8),
    location_accuracy DECIMAL(10,2),
    
    -- Evidence
    attempt_photo_url TEXT,
    attempt_signature_url TEXT,
    customer_name_at_attempt VARCHAR(150),
    
    created_at TIMESTAMP DEFAULT NOW(),
    
    -- Notes
    attempt_notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_delivery_attempts_shipment ON src_delivery_attempts(shipment_id);
CREATE INDEX IF NOT EXISTS idx_delivery_attempts_assignment ON src_delivery_attempts(delivery_assignment_id);
CREATE INDEX IF NOT EXISTS idx_delivery_attempts_date ON src_delivery_attempts(attempt_date DESC);

-- ─── 11. PROOF OF DELIVERY (Delivery confirmation evidence) ───────────────────
CREATE TABLE IF NOT EXISTS src_proof_of_delivery (
    id SERIAL PRIMARY KEY,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE NOT NULL UNIQUE,
    delivery_assignment_id INTEGER REFERENCES src_delivery_assignments(id) ON DELETE SET NULL,
    
    -- Delivery Details
    delivered_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    delivered_at TIMESTAMP NOT NULL,
    delivery_date DATE NOT NULL,
    delivery_time TIME NOT NULL,
    
    -- Recipient Details
    recipient_name VARCHAR(150),
    recipient_relation VARCHAR(50),
    recipient_phone VARCHAR(30),
    
    -- Verification
    verification_method VARCHAR(30) CHECK (verification_method IN ('signature','otp','photo','id_proof','none')),
    signature_url TEXT,
    photo_url TEXT,
    id_proof_url TEXT,
    otp_verified BOOLEAN DEFAULT FALSE,
    
    -- Location
    delivery_latitude DECIMAL(10,8),
    delivery_longitude DECIMAL(11,8),
    location_accuracy DECIMAL(10,2),
    
    -- Package Condition
    package_condition VARCHAR(50) DEFAULT 'good' CHECK (package_condition IN ('good','damaged','tampered','wet','other')),
    condition_notes TEXT,
    
    -- Additional Evidence
    additional_photos JSONB, -- Array of URLs
    delivery_video_url TEXT,
    
    created_at TIMESTAMP DEFAULT NOW(),
    
    -- Notes
    delivery_notes TEXT,
    customer_feedback TEXT
);

CREATE INDEX IF NOT EXISTS idx_pod_shipment ON src_proof_of_delivery(shipment_id);
CREATE INDEX IF NOT EXISTS idx_pod_delivered_by ON src_proof_of_delivery(delivered_by);
CREATE INDEX IF NOT EXISTS idx_pod_date ON src_proof_of_delivery(delivery_date DESC);

-- ─── 12. RETURN SHIPMENTS (Customer returns & exchanges) ──────────────────────
CREATE TABLE IF NOT EXISTS src_return_shipments (
    id SERIAL PRIMARY KEY,
    return_id VARCHAR(50) UNIQUE NOT NULL,
    original_shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE RESTRICT NOT NULL,
    original_order_id INTEGER REFERENCES src_orders(id) ON DELETE RESTRICT NOT NULL,
    
    -- Return Details
    return_type VARCHAR(30) NOT NULL CHECK (return_type IN ('return','exchange','replacement','refund')),
    return_reason VARCHAR(200),
    return_category VARCHAR(50), -- defective, size_issue, wrong_product, etc.
    customer_remarks TEXT,
    
    -- Return Request
    requested_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL NOT NULL,
    requested_at TIMESTAMP DEFAULT NOW(),
    
    -- Approval
    approval_status VARCHAR(30) DEFAULT 'pending' CHECK (approval_status IN ('pending','approved','rejected','auto_approved')),
    approved_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP,
    rejection_reason TEXT,
    
    -- Reverse Shipment
    reverse_shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE SET NULL,
    reverse_tracking_number VARCHAR(100),
    reverse_courier_partner_id INTEGER REFERENCES src_courier_partners(id) ON DELETE SET NULL,
    
    -- Product Condition
    expected_condition VARCHAR(50),
    actual_condition VARCHAR(50),
    condition_verified_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    condition_verified_at TIMESTAMP,
    condition_photos JSONB,
    
    -- Refund/Exchange
    refund_amount DECIMAL(10,2),
    refund_method VARCHAR(50),
    refund_status VARCHAR(30),
    refund_processed_at TIMESTAMP,
    exchange_product_id INTEGER REFERENCES src_products(id) ON DELETE SET NULL,
    
    -- Charges
    return_shipping_charges DECIMAL(10,2) DEFAULT 0,
    restocking_fee DECIMAL(10,2) DEFAULT 0,
    deduction_amount DECIMAL(10,2) DEFAULT 0,
    
    -- Status
    status VARCHAR(30) DEFAULT 'initiated' CHECK (status IN (
        'initiated','approved','pickup_scheduled','picked_up','in_transit',
        'received','qc_pending','qc_completed','refund_pending','refund_processed',
        'exchange_dispatched','completed','cancelled','rejected'
    )),
    
    -- Warehouse Receipt
    received_at_warehouse_id INTEGER REFERENCES src_warehouses(id) ON DELETE SET NULL,
    received_at TIMESTAMP,
    received_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    
    -- Timestamps
    pickup_scheduled_at TIMESTAMP,
    picked_up_at TIMESTAMP,
    completed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    
    -- Notes
    return_notes TEXT,
    admin_notes TEXT,
    qc_notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_return_shipments_original ON src_return_shipments(original_shipment_id);
CREATE INDEX IF NOT EXISTS idx_return_shipments_order ON src_return_shipments(original_order_id);
CREATE INDEX IF NOT EXISTS idx_return_shipments_status ON src_return_shipments(status);
CREATE INDEX IF NOT EXISTS idx_return_shipments_requested_by ON src_return_shipments(requested_by);

-- ─── 13. RTO SHIPMENTS (Return to Origin tracking) ────────────────────────────
CREATE TABLE IF NOT EXISTS src_rto_shipments (
    id SERIAL PRIMARY KEY,
    rto_id VARCHAR(50) UNIQUE NOT NULL,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE RESTRICT NOT NULL UNIQUE,
    
    -- RTO Details
    rto_reason VARCHAR(200),
    rto_category VARCHAR(50), -- customer_refused, address_incorrect, customer_unavailable, etc.
    
    -- Initiation
    initiated_at TIMESTAMP NOT NULL,
    initiated_by VARCHAR(50) DEFAULT 'courier', -- courier, customer, system
    
    -- Tracking
    rto_tracking_number VARCHAR(100),
    rto_status VARCHAR(50) DEFAULT 'initiated',
    
    -- Timestamps
    rto_dispatched_at TIMESTAMP,
    rto_in_transit_at TIMESTAMP,
    rto_delivered_at TIMESTAMP,
    expected_rto_delivery DATE,
    
    -- Warehouse Receipt
    received_at_warehouse_id INTEGER REFERENCES src_warehouses(id) ON DELETE SET NULL,
    received_at TIMESTAMP,
    received_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    
    -- Product Condition
    product_condition VARCHAR(50),
    condition_notes TEXT,
    damage_photos JSONB,
    
    -- Financial Impact
    rto_charges DECIMAL(10,2),
    recovery_amount DECIMAL(10,2),
    loss_amount DECIMAL(10,2),
    
    -- Resolution
    resolution_status VARCHAR(30) DEFAULT 'pending' CHECK (resolution_status IN (
        'pending','restocked','refund_processed','written_off','investigation','resolved'
    )),
    resolved_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMP,
    resolution_notes TEXT,
    
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    
    -- Notes
    rto_notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_rto_shipments_shipment ON src_rto_shipments(shipment_id);
CREATE INDEX IF NOT EXISTS idx_rto_shipments_status ON src_rto_shipments(rto_status);
CREATE INDEX IF NOT EXISTS idx_rto_shipments_warehouse ON src_rto_shipments(received_at_warehouse_id);

-- ─── 14. SHIPMENT STAFF ASSIGNMENTS (Multi-user workflow tracking) ────────────
CREATE TABLE IF NOT EXISTS src_shipment_staff_assignments (
    id SERIAL PRIMARY KEY,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE NOT NULL,
    user_id INTEGER REFERENCES src_users(id) ON DELETE CASCADE NOT NULL,
    
    -- Assignment Details
    role_in_shipment VARCHAR(50) NOT NULL, -- picker, packer, dispatcher, courier, delivery_person
    assigned_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMP DEFAULT NOW(),
    
    -- Status
    status VARCHAR(30) DEFAULT 'assigned' CHECK (status IN ('assigned','in_progress','completed','cancelled')),
    
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    
    -- Notes
    assignment_notes TEXT,
    completion_notes TEXT,
    
    UNIQUE(shipment_id, user_id, role_in_shipment)
);

CREATE INDEX IF NOT EXISTS idx_staff_assignments_shipment ON src_shipment_staff_assignments(shipment_id);
CREATE INDEX IF NOT EXISTS idx_staff_assignments_user ON src_shipment_staff_assignments(user_id);

-- ─── 15. SHIPMENT NOTIFICATIONS LOG (Track all shipment notifications) ────────
CREATE TABLE IF NOT EXISTS src_shipment_notifications (
    id SERIAL PRIMARY KEY,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE,
    order_id INTEGER REFERENCES src_orders(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    
    -- Notification Details
    notification_type VARCHAR(50) NOT NULL, -- email, whatsapp, sms, push
    channel VARCHAR(30) NOT NULL,
    template_name VARCHAR(100),
    
    -- Recipient
    recipient_name VARCHAR(150),
    recipient_email VARCHAR(150),
    recipient_phone VARCHAR(30),
    
    -- Content
    subject VARCHAR(300),
    message_body TEXT,
    notification_data JSONB, -- Template variables
    
    -- Status
    status VARCHAR(30) DEFAULT 'pending' CHECK (status IN ('pending','sent','delivered','failed','bounced')),
    delivery_status VARCHAR(100),
    
    -- External References
    external_id VARCHAR(200), -- WhatsApp message ID, email ID, etc.
    provider_response TEXT,
    
    -- Timestamps
    scheduled_at TIMESTAMP,
    sent_at TIMESTAMP,
    delivered_at TIMESTAMP,
    failed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    
    -- Retry
    retry_count INTEGER DEFAULT 0,
    max_retries INTEGER DEFAULT 3,
    next_retry_at TIMESTAMP,
    
    -- Error
    error_message TEXT,
    error_code VARCHAR(50)
);

CREATE INDEX IF NOT EXISTS idx_shipment_notifications_shipment ON src_shipment_notifications(shipment_id);
CREATE INDEX IF NOT EXISTS idx_shipment_notifications_user ON src_shipment_notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_shipment_notifications_status ON src_shipment_notifications(status);
CREATE INDEX IF NOT EXISTS idx_shipment_notifications_created ON src_shipment_notifications(created_at DESC);

-- ─── 16. SHIPMENT AUTOMATION RULES (Workflow automation) ──────────────────────
CREATE TABLE IF NOT EXISTS src_shipment_automation_rules (
    id SERIAL PRIMARY KEY,
    rule_name VARCHAR(150) NOT NULL,
    rule_description TEXT,
    
    -- Rule Configuration
    trigger_event VARCHAR(100) NOT NULL, -- order_created, payment_received, shipment_created, etc.
    trigger_conditions JSONB, -- {payment_method: "COD", amount: {$gt: 1000}}
    
    -- Actions
    actions JSONB NOT NULL, -- [{type: "create_shipment", params: {...}}, {type: "send_notification", params: {...}}]
    
    -- Execution
    execution_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    
    -- Filtering
    business_id INTEGER REFERENCES src_businesses(id) ON DELETE CASCADE,
    warehouse_id INTEGER REFERENCES src_warehouses(id) ON DELETE SET NULL,
    applies_to_payment_methods JSONB, -- ["COD", "prepaid"]
    applies_to_courier_partners JSONB, -- [1, 2, 3] (IDs)
    
    -- Statistics
    total_executions INTEGER DEFAULT 0,
    successful_executions INTEGER DEFAULT 0,
    failed_executions INTEGER DEFAULT 0,
    last_executed_at TIMESTAMP,
    
    -- Management
    created_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    updated_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_rules_trigger ON src_shipment_automation_rules(trigger_event);
CREATE INDEX IF NOT EXISTS idx_automation_rules_active ON src_shipment_automation_rules(is_active);

-- ─── 17. SHIPMENT AUTOMATION LOGS (Track automation execution) ────────────────
CREATE TABLE IF NOT EXISTS src_shipment_automation_logs (
    id SERIAL PRIMARY KEY,
    rule_id INTEGER REFERENCES src_shipment_automation_rules(id) ON DELETE CASCADE,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE,
    order_id INTEGER REFERENCES src_orders(id) ON DELETE CASCADE,
    
    -- Execution Details
    trigger_event VARCHAR(100),
    trigger_data JSONB,
    
    -- Result
    execution_status VARCHAR(30) CHECK (execution_status IN ('success','failed','skipped','error')),
    actions_executed JSONB, -- Array of action results
    
    -- Error
    error_message TEXT,
    error_stack TEXT,
    
    -- Timing
    execution_started_at TIMESTAMP DEFAULT NOW(),
    execution_completed_at TIMESTAMP,
    execution_duration_ms INTEGER,
    
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_logs_rule ON src_shipment_automation_logs(rule_id);
CREATE INDEX IF NOT EXISTS idx_automation_logs_shipment ON src_shipment_automation_logs(shipment_id);
CREATE INDEX IF NOT EXISTS idx_automation_logs_created ON src_shipment_automation_logs(created_at DESC);

-- ─── 18. SHIPMENT AUDIT LOGS (Complete audit trail) ───────────────────────────
CREATE TABLE IF NOT EXISTS src_shipment_audit_logs (
    id SERIAL PRIMARY KEY,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE,
    related_table VARCHAR(100),
    related_id INTEGER,
    
    -- Action Details
    action_type VARCHAR(50) NOT NULL, -- created, updated, status_changed, assigned, cancelled, etc.
    action_category VARCHAR(50), -- shipment, tracking, packing, dispatch, delivery, return
    
    -- Actor
    performed_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    performed_by_role VARCHAR(50),
    performed_by_name VARCHAR(150),
    
    -- Changes
    field_changed VARCHAR(100),
    old_value TEXT,
    new_value TEXT,
    change_summary TEXT,
    
    -- Context
    ip_address INET,
    user_agent TEXT,
    request_id VARCHAR(100),
    
    -- Additional Data
    metadata JSONB,
    
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_shipment ON src_shipment_audit_logs(shipment_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_performed_by ON src_shipment_audit_logs(performed_by);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON src_shipment_audit_logs(action_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON src_shipment_audit_logs(created_at DESC);

-- ─── 19. WHATSAPP TEMPLATES (Message templates for shipments) ─────────────────
CREATE TABLE IF NOT EXISTS src_shipment_whatsapp_templates (
    id SERIAL PRIMARY KEY,
    template_name VARCHAR(100) UNIQUE NOT NULL,
    template_category VARCHAR(50) NOT NULL, -- order, shipment, delivery, return
    template_language VARCHAR(10) DEFAULT 'en',
    
    -- Template Content
    header TEXT,
    body TEXT NOT NULL,
    footer TEXT,
    buttons JSONB,
    
    -- Variables
    template_variables JSONB, -- {customer_name, order_id, tracking_number, etc.}
    
    -- WhatsApp API
    whatsapp_template_id VARCHAR(200),
    whatsapp_template_status VARCHAR(50),
    
    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    is_approved BOOLEAN DEFAULT FALSE,
    
    -- Usage Stats
    total_sent INTEGER DEFAULT 0,
    total_delivered INTEGER DEFAULT 0,
    total_failed INTEGER DEFAULT 0,
    
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_templates_category ON src_shipment_whatsapp_templates(template_category);
CREATE INDEX IF NOT EXISTS idx_whatsapp_templates_active ON src_shipment_whatsapp_templates(is_active);

-- ─── 20. EMAIL TEMPLATES (Email templates for shipments) ──────────────────────
CREATE TABLE IF NOT EXISTS src_shipment_email_templates (
    id SERIAL PRIMARY KEY,
    template_name VARCHAR(100) UNIQUE NOT NULL,
    template_category VARCHAR(50) NOT NULL, -- order, shipment, delivery, return
    
    -- Template Content
    subject VARCHAR(300) NOT NULL,
    html_body TEXT NOT NULL,
    text_body TEXT,
    
    -- Design
    template_design JSONB, -- Colors, logo, layout settings
    
    -- Variables
    template_variables JSONB,
    
    -- Preview
    preview_image_url TEXT,
    
    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    is_default BOOLEAN DEFAULT FALSE,
    
    -- Usage Stats
    total_sent INTEGER DEFAULT 0,
    total_opened INTEGER DEFAULT 0,
    total_clicked INTEGER DEFAULT 0,
    
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_templates_category ON src_shipment_email_templates(template_category);
CREATE INDEX IF NOT EXISTS idx_email_templates_active ON src_shipment_email_templates(is_active);

-- ─── 21. SHIPMENT DOCUMENTS (Store all shipment-related documents) ────────────
CREATE TABLE IF NOT EXISTS src_shipment_documents (
    id SERIAL PRIMARY KEY,
    shipment_id INTEGER REFERENCES src_shipments(id) ON DELETE CASCADE NOT NULL,
    
    -- Document Details
    document_type VARCHAR(50) NOT NULL, -- label, invoice, packing_slip, manifest, pod, receipt
    document_name VARCHAR(200),
    file_name VARCHAR(300),
    
    -- Storage
    file_url TEXT NOT NULL,
    file_size INTEGER, -- in bytes
    mime_type VARCHAR(100),
    storage_provider VARCHAR(50) DEFAULT 'cloudinary',
    
    -- Metadata
    document_number VARCHAR(100),
    generated_by INTEGER REFERENCES src_users(id) ON DELETE SET NULL,
    generated_at TIMESTAMP DEFAULT NOW(),
    
    -- Access
    is_public BOOLEAN DEFAULT FALSE,
    access_token VARCHAR(100),
    
    -- Version
    version INTEGER DEFAULT 1,
    is_latest BOOLEAN DEFAULT TRUE,
    
    created_at TIMESTAMP DEFAULT NOW(),
    
    -- Notes
    document_notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_shipment_documents_shipment ON src_shipment_documents(shipment_id);
CREATE INDEX IF NOT EXISTS idx_shipment_documents_type ON src_shipment_documents(document_type);

-- ─── 22. EXTEND EXISTING TABLES ───────────────────────────────────────────────

-- Add tracking columns to src_orders if they don't exist
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS tracking_id VARCHAR(100);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS courier_name VARCHAR(100);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS shipment_status VARCHAR(50);
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS tracking_synced_at TIMESTAMP;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS estimated_delivery DATE;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMP;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP;
ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

-- Create tracking logs table if it doesn't exist (backward compatibility)
CREATE TABLE IF NOT EXISTS src_tracking_logs (
    id SERIAL PRIMARY KEY,
    order_id INTEGER REFERENCES src_orders(id) ON DELETE CASCADE,
    awb VARCHAR(100),
    status VARCHAR(100),
    location VARCHAR(200),
    instructions TEXT,
    scanned_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tracking_logs_order ON src_tracking_logs(order_id);
CREATE INDEX IF NOT EXISTS idx_tracking_logs_awb ON src_tracking_logs(awb);

-- Add shipment-related columns to src_users (staff management)
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS department VARCHAR(50);
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS shift VARCHAR(30);
ALTER TABLE src_users ADD COLUMN IF NOT EXISTS is_logistics_staff BOOLEAN DEFAULT FALSE;

-- ═══════════════════════════════════════════════════════════════════════════════
-- TRIGGERS FOR AUTOMATIC UPDATES
-- ═══════════════════════════════════════════════════════════════════════════════

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply triggers to tables with updated_at
DROP TRIGGER IF EXISTS update_shipments_updated_at ON src_shipments;
CREATE TRIGGER update_shipments_updated_at BEFORE UPDATE ON src_shipments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_courier_partners_updated_at ON src_courier_partners;
CREATE TRIGGER update_courier_partners_updated_at BEFORE UPDATE ON src_courier_partners
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_manifests_updated_at ON src_dispatch_manifests;
CREATE TRIGGER update_manifests_updated_at BEFORE UPDATE ON src_dispatch_manifests
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_return_shipments_updated_at ON src_return_shipments;
CREATE TRIGGER update_return_shipments_updated_at BEFORE UPDATE ON src_return_shipments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_rto_shipments_updated_at ON src_rto_shipments;
CREATE TRIGGER update_rto_shipments_updated_at BEFORE UPDATE ON src_rto_shipments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ═══════════════════════════════════════════════════════════════════════════════
-- VIEWS FOR COMMON QUERIES
-- ═══════════════════════════════════════════════════════════════════════════════

-- View: Shipment Details with Order and Courier Info
CREATE OR REPLACE VIEW vw_shipment_details AS
SELECT 
    s.*,
    o.order_id as order_number,
    o.full_name as customer_name,
    o.mobile as customer_phone,
    o.email as customer_email,
    o.total as order_total,
    o.payment_method as order_payment_method,
    o.payment_status,
    cp.name as courier_partner_name,
    cp.logo_url as courier_logo,
    w.name as warehouse_name,
    u_packer.name as packer_name,
    u_dispatcher.name as dispatcher_name,
    u_delivery.name as delivery_person_name
FROM src_shipments s
LEFT JOIN src_orders o ON s.order_id = o.id
LEFT JOIN src_courier_partners cp ON s.courier_partner_id = cp.id
LEFT JOIN src_warehouses w ON s.warehouse_id = w.id
LEFT JOIN src_users u_packer ON s.assigned_packer_id = u_packer.id
LEFT JOIN src_users u_dispatcher ON s.assigned_dispatcher_id = u_dispatcher.id
LEFT JOIN src_users u_delivery ON s.assigned_delivery_person_id = u_delivery.id;

-- View: Pending Shipments (needs action)
CREATE OR REPLACE VIEW vw_pending_shipments AS
SELECT s.*, o.order_id, o.full_name, o.created_at as order_date
FROM src_shipments s
JOIN src_orders o ON s.order_id = o.id
WHERE s.status IN ('pending', 'processing', 'ready_for_dispatch')
  AND s.is_archived = FALSE
ORDER BY s.priority DESC, s.created_at ASC;

-- View: Today's Deliveries
CREATE OR REPLACE VIEW vw_todays_deliveries AS
SELECT s.*, o.order_id, o.full_name, o.mobile
FROM src_shipments s
JOIN src_orders o ON s.order_id = o.id
WHERE s.estimated_delivery_date = CURRENT_DATE
  AND s.status NOT IN ('delivered', 'cancelled')
ORDER BY s.priority DESC;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SEED DATA: DEFAULT COURIER PARTNERS
-- ═══════════════════════════════════════════════════════════════════════════════

-- Insert Delhivery (already integrated)
INSERT INTO src_courier_partners (name, slug, display_name, courier_code, integration_type, is_active, is_cod_available, is_prepaid_available)
VALUES ('Delhivery', 'delhivery', 'Delhivery Logistics', 'DELHIVERY', 'api', TRUE, TRUE, TRUE)
ON CONFLICT (slug) DO NOTHING;

-- Insert other popular couriers (manual integration initially)
INSERT INTO src_courier_partners (name, slug, display_name, courier_code, integration_type, is_active, is_cod_available, is_prepaid_available)
VALUES 
    ('Blue Dart', 'bluedart', 'Blue Dart Express', 'BLUEDART', 'manual', TRUE, TRUE, TRUE),
    ('DTDC', 'dtdc', 'DTDC Courier', 'DTDC', 'manual', TRUE, TRUE, TRUE),
    ('Xpressbees', 'xpressbees', 'Xpressbees Logistics', 'XPRESSBEES', 'manual', TRUE, TRUE, TRUE),
    ('Ecom Express', 'ecom-express', 'Ecom Express', 'ECOMEXPRESS', 'manual', TRUE, TRUE, TRUE),
    ('India Post', 'india-post', 'India Post', 'INDIAPOST', 'manual', TRUE, FALSE, TRUE),
    ('FedEx', 'fedex', 'FedEx India', 'FEDEX', 'manual', TRUE, FALSE, TRUE),
    ('DHL', 'dhl', 'DHL Express', 'DHL', 'manual', FALSE, FALSE, TRUE),
    ('Aramex', 'aramex', 'Aramex India', 'ARAMEX', 'manual', FALSE, TRUE, TRUE)
ON CONFLICT (slug) DO NOTHING;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SEED DATA: DEFAULT WHATSAPP TEMPLATES
-- ═══════════════════════════════════════════════════════════════════════════════

INSERT INTO src_shipment_whatsapp_templates (template_name, template_category, body, template_variables, is_active)
VALUES
    ('shipment_created', 'shipment', 
     'Hello {{customer_name}}, your NOREN order {{order_id}} is being prepared for shipment. We will notify you once it is dispatched. Thank you!',
     '["customer_name", "order_id"]'::jsonb, TRUE),
    
    ('shipment_dispatched', 'shipment',
     'Hello {{customer_name}}, your NOREN order {{order_id}} has been dispatched! Courier: {{courier_name}}, Tracking: {{tracking_number}}. Estimated delivery: {{estimated_delivery}}. Track at: {{tracking_url}}',
     '["customer_name", "order_id", "courier_name", "tracking_number", "estimated_delivery", "tracking_url"]'::jsonb, TRUE),
    
    ('out_for_delivery', 'delivery',
     'Hello {{customer_name}}, your NOREN order {{order_id}} is out for delivery today! Please keep {{cod_amount}} ready. Contact delivery person: {{delivery_person_phone}}',
     '["customer_name", "order_id", "cod_amount", "delivery_person_phone"]'::jsonb, TRUE),
    
    ('delivered', 'delivery',
     'Hello {{customer_name}}, your NOREN order {{order_id}} has been delivered successfully! Thank you for shopping with us. Please rate your experience: {{review_url}}',
     '["customer_name", "order_id", "review_url"]'::jsonb, TRUE),
    
    ('delivery_failed', 'delivery',
     'Hello {{customer_name}}, delivery attempt for your NOREN order {{order_id}} failed. Reason: {{failure_reason}}. Next attempt: {{next_attempt_date}}. Contact us: {{support_phone}}',
     '["customer_name", "order_id", "failure_reason", "next_attempt_date", "support_phone"]'::jsonb, TRUE),
    
    ('return_approved', 'return',
     'Hello {{customer_name}}, your return request for order {{order_id}} has been approved. Reverse pickup scheduled on {{pickup_date}}. Refund will be processed after quality check.',
     '["customer_name", "order_id", "pickup_date"]'::jsonb, TRUE)
ON CONFLICT (template_name) DO NOTHING;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SEED DATA: DEFAULT EMAIL TEMPLATES
-- ═══════════════════════════════════════════════════════════════════════════════

INSERT INTO src_shipment_email_templates (template_name, template_category, subject, html_body, text_body, is_active, is_default)
VALUES
    ('shipment_dispatched_email', 'shipment',
     'Your NOREN Order {{order_id}} has been Dispatched!',
     '<html><body><h2>Hi {{customer_name}},</h2><p>Your order <strong>{{order_id}}</strong> has been dispatched!</p><p><strong>Courier:</strong> {{courier_name}}<br><strong>Tracking Number:</strong> {{tracking_number}}<br><strong>Estimated Delivery:</strong> {{estimated_delivery}}</p><p><a href="{{tracking_url}}">Track Your Order</a></p><p>Thank you for shopping with NOREN!</p></body></html>',
     'Hi {{customer_name}}, Your order {{order_id}} has been dispatched! Courier: {{courier_name}}, Tracking: {{tracking_number}}. Track at: {{tracking_url}}',
     TRUE, TRUE),
    
    ('delivery_success_email', 'delivery',
     'Your NOREN Order {{order_id}} has been Delivered!',
     '<html><body><h2>Hi {{customer_name}},</h2><p>Your order <strong>{{order_id}}</strong> has been successfully delivered!</p><p>Thank you for shopping with NOREN. We hope you love your purchase!</p><p><a href="{{review_url}}">Write a Review</a></p></body></html>',
     'Hi {{customer_name}}, Your order {{order_id}} has been delivered successfully! Please rate your experience at: {{review_url}}',
     TRUE, TRUE)
ON CONFLICT (template_name) DO NOTHING;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SEQUENCES
-- ═══════════════════════════════════════════════════════════════════════════════
CREATE SEQUENCE IF NOT EXISTS shipment_id_seq START 1;

-- Manifest pickup person column
ALTER TABLE src_dispatch_manifests ADD COLUMN IF NOT EXISTS pickup_person_name VARCHAR(150);

-- ═══════════════════════════════════════════════════════════════════════════════
-- END OF MIGRATION
-- ═══════════════════════════════════════════════════════════════════════════════
