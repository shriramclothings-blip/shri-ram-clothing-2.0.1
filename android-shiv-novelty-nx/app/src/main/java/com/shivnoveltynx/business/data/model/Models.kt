package com.shivnoveltynx.business.data.model

import com.google.gson.annotations.SerializedName

data class LoginRequest(
    val email: String,
    val password: String,
)

data class LoginResponse(
    val token: String? = null,
    val accessToken: String? = null,
    val refreshToken: String? = null,
    val user: StaffUser? = null,
    val message: String? = null,
) {
    fun resolvedToken(): String? = token ?: accessToken
}

data class StaffUser(
    val id: Int = 0,
    val name: String = "",
    val email: String = "",
    val role: String = "",
    @SerializedName("business_id") val businessId: Int? = null,
)

data class CategoryDto(
    val id: Int = 0,
    val name: String = "",
    val slug: String? = null,
    @SerializedName("parent_id") val parentId: Int? = null,
)
data class CategoriesResponse(val success: Boolean = false, val categories: List<CategoryDto> = emptyList())

data class ProductLocation(
    @SerializedName("storage_location") val storageLocation: String? = null,
    @SerializedName("shelf_code") val shelfCode: String? = null,
    @SerializedName("rack_code") val rackCode: String? = null,
    @SerializedName("warehouse_stock") val warehouseStock: Int = 0,
    @SerializedName("store_stock") val storeStock: Int = 0,
)

data class ProductVariantDto(
    val id: Int = 0,
    val size: String? = null,
    val color: String? = null,
    val sku: String? = null,
    val barcode: String? = null,
    @SerializedName("qr_identifier") val qrIdentifier: String? = null,
    @SerializedName("variant_label") val variantLabel: String? = null,
    val stock: Int = 0,
    @SerializedName("reserved_stock") val reservedStock: Int = 0,
    @SerializedName("damaged_stock") val damagedStock: Int = 0,
    @SerializedName("warehouse_stock") val warehouseStock: Int = 0,
    @SerializedName("store_stock") val storeStock: Int = 0,
    val mrp: Double? = null,
    @SerializedName("selling_price") val sellingPrice: Double? = null,
    @SerializedName("is_available") val isAvailable: Boolean = true,
    @SerializedName("image_url") val imageUrl: String? = null,
)

data class VerifiedProduct(
    val id: Int = 0,
    @SerializedName("product_code") val productCode: String = "",
    val name: String = "",
    val description: String = "",
    val image: String? = null,
    val images: List<String> = emptyList(),
    val sku: String = "",
    val barcode: String? = null,
    @SerializedName("qr_identifier") val qrIdentifier: String? = null,
    val category: String = "",
    @SerializedName("category_id") val categoryId: Int? = null,
    @SerializedName("selling_price") val sellingPrice: Double = 0.0,
    val mrp: Double = 0.0,
    @SerializedName("discount_percent") val discountPercent: Double = 0.0,
    @SerializedName("purchase_price") val purchasePrice: Double = 0.0,
    @SerializedName("gst_rate") val gstRate: Double = 0.0,
    @SerializedName("hsn_code") val hsnCode: String? = null,
    @SerializedName("available_stock") val availableStock: Int = 0,
    @SerializedName("reserved_stock") val reservedStock: Int = 0,
    @SerializedName("damaged_stock") val damagedStock: Int = 0,
    @SerializedName("total_stock") val totalStock: Int = 0,
    @SerializedName("warehouse_stock") val warehouseStock: Int = 0,
    @SerializedName("store_stock") val storeStock: Int = 0,
    @SerializedName("min_stock_threshold") val minStockThreshold: Int = 5,
    @SerializedName("units_sold") val unitsSold: Int = 0,
    @SerializedName("product_status") val productStatus: String = "approved",
    @SerializedName("availability_status") val availabilityStatus: String = "IN STOCK",
    @SerializedName("online_visible") val onlineVisible: Boolean = true,
    @SerializedName("visibility_status") val visibilityStatus: String = "LIVE ON WEBSITE",
    val location: ProductLocation? = null,
    @SerializedName("size_mode") val sizeMode: String = "no_size",
    val variants: List<ProductVariantDto> = emptyList(),
    @SerializedName("matched_variant_id") val matchedVariantId: Int? = null,
    @SerializedName("last_inventory_update") val lastInventoryUpdate: String? = null,
    @SerializedName("synced_at") val syncedAt: String? = null,
)

data class ProductDetailResponse(val success: Boolean = false, val product: VerifiedProduct? = null)

data class ProductListItem(
    val id: Int = 0,
    val name: String = "",
    val description: String = "",
    val sku: String? = null,
    val barcode: String? = null,
    @SerializedName("qr_identifier") val qrIdentifier: String? = null,
    @SerializedName("product_code") val productCode: String? = null,
    @SerializedName("category_id") val categoryId: Int? = null,
    val category: String? = null,
    @SerializedName("selling_price") val sellingPrice: Double = 0.0,
    val price: Double = 0.0,
    val mrp: Double = 0.0,
    @SerializedName("discount_percent") val discountPercent: Double = 0.0,
    @SerializedName("purchase_price") val purchasePrice: Double = 0.0,
    @SerializedName("gst_rate") val gstRate: Double = 0.0,
    @SerializedName("hsn_code") val hsnCode: String? = null,
    @SerializedName("available_stock") val availableStock: Int = 0,
    @SerializedName("reserved_stock") val reservedStock: Int = 0,
    @SerializedName("damaged_stock") val damagedStock: Int = 0,
    @SerializedName("total_stock") val totalStock: Int = 0,
    @SerializedName("warehouse_stock") val warehouseStock: Int = 0,
    @SerializedName("store_stock") val storeStock: Int = 0,
    @SerializedName("min_stock_threshold") val minStockThreshold: Int = 5,
    @SerializedName("storage_location") val storageLocation: String? = null,
    @SerializedName("shelf_code") val shelfCode: String? = null,
    @SerializedName("rack_code") val rackCode: String? = null,
    @SerializedName("size_mode") val sizeMode: String = "no_size",
    val status: String = "approved",
    @SerializedName("online_visible") val onlineVisible: Boolean = true,
    @SerializedName("availability_status") val availabilityStatus: String = "IN STOCK",
    val image: String? = null,
) {
    fun toVerifiedProduct(): VerifiedProduct = VerifiedProduct(
        id = id,
        productCode = productCode ?: "SNX-$id",
        name = name,
        description = description,
        image = image,
        sku = sku ?: productCode ?: "SNX-$id",
        barcode = barcode,
        qrIdentifier = qrIdentifier,
        category = category ?: "Uncategorized",
        categoryId = categoryId,
        sellingPrice = if (sellingPrice > 0) sellingPrice else price,
        mrp = if (mrp > 0) mrp else price,
        discountPercent = discountPercent,
        purchasePrice = purchasePrice,
        gstRate = gstRate,
        hsnCode = hsnCode,
        availableStock = availableStock,
        reservedStock = reservedStock,
        damagedStock = damagedStock,
        totalStock = totalStock,
        warehouseStock = warehouseStock,
        storeStock = storeStock,
        minStockThreshold = minStockThreshold,
        productStatus = status,
        availabilityStatus = availabilityStatus,
        onlineVisible = onlineVisible,
        sizeMode = sizeMode,
        location = ProductLocation(storageLocation, shelfCode, rackCode, warehouseStock, storeStock),
    )
}

data class ProductsResponse(val success: Boolean = false, val products: List<ProductListItem> = emptyList())

data class VariantInput(
    val size: String,
    val stock: Int,
    @SerializedName("selling_price") val sellingPrice: Double,
    val mrp: Double,
    val sku: String? = null,
)

data class SaveProductRequest(
    val name: String,
    val description: String = "",
    @SerializedName("category_id") val categoryId: Int? = null,
    val mrp: Double,
    @SerializedName("selling_price") val sellingPrice: Double,
    @SerializedName("purchase_price") val purchasePrice: Double = 0.0,
    @SerializedName("gst_rate") val gstRate: Double = 0.0,
    @SerializedName("hsn_code") val hsnCode: String? = null,
    val sku: String? = null,
    val barcode: String? = null,
    @SerializedName("qr_identifier") val qrIdentifier: String? = null,
    @SerializedName("size_mode") val sizeMode: String = "no_size",
    @SerializedName("initial_stock") val initialStock: Int = 0,
    @SerializedName("warehouse_stock") val warehouseStock: Int = 0,
    @SerializedName("store_stock") val storeStock: Int = 0,
    @SerializedName("storage_location") val storageLocation: String = "Main Store",
    @SerializedName("shelf_code") val shelfCode: String = "",
    @SerializedName("rack_code") val rackCode: String = "",
    @SerializedName("min_stock_threshold") val minStockThreshold: Int = 5,
    val status: String = "approved",
    @SerializedName("online_visible") val onlineVisible: Boolean = true,
    val variants: List<VariantInput>? = null,
)

data class UploadedImageDto(val id: Int = 0, @SerializedName("image_url") val imageUrl: String = "", @SerializedName("is_primary") val isPrimary: Boolean = true)
data class UploadImageResponse(val success: Boolean = false, val image: UploadedImageDto? = null, val message: String? = null)

data class ScanResponse(
    val success: Boolean = false,
    val found: Boolean = false,
    @SerializedName("scanned_code") val scannedCode: String = "",
    @SerializedName("availability_status") val availabilityStatus: String? = null,
    val message: String? = null,
    val product: VerifiedProduct? = null,
)

data class InventoryActionRequest(
    @SerializedName("product_id") val productId: Int,
    @SerializedName("variant_id") val variantId: Int? = null,
    val action: String,
    val quantity: Int = 0,
    val reason: String = "",
    @SerializedName("from_location") val fromLocation: String? = null,
    @SerializedName("to_location") val toLocation: String? = null,
    @SerializedName("storage_location") val storageLocation: String? = null,
    @SerializedName("shelf_code") val shelfCode: String? = null,
    @SerializedName("rack_code") val rackCode: String? = null,
    @SerializedName("min_stock_threshold") val minStockThreshold: Int? = null,
    @SerializedName("client_txn_id") val clientTxnId: String? = null,
)

data class InventoryActionResponse(
    val success: Boolean = false,
    val duplicate: Boolean = false,
    @SerializedName("txn_id") val txnId: Long? = null,
    val message: String? = null,
    val product: VerifiedProduct? = null,
)

data class DashboardKpis(
    @SerializedName("period_sales") val periodSales: Double = 0.0,
    @SerializedName("period_orders") val periodOrders: Int = 0,
    @SerializedName("total_orders") val totalOrders: Int = 0,
    @SerializedName("pending_orders") val pendingOrders: Int = 0,
    @SerializedName("completed_orders") val completedOrders: Int = 0,
    @SerializedName("returned_orders") val returnedOrders: Int = 0,
    @SerializedName("total_revenue") val totalRevenue: Double = 0.0,
    @SerializedName("total_customers") val totalCustomers: Int = 0,
    @SerializedName("total_products") val totalProducts: Int = 0,
    @SerializedName("total_units") val totalUnits: Int = 0,
    @SerializedName("inventory_value") val inventoryValue: Double = 0.0,
    @SerializedName("low_stock") val lowStock: Int = 0,
    @SerializedName("out_of_stock") val outOfStock: Int = 0,
)

data class TrendPoint(val label: String = "", val sales: Double = 0.0)

data class InventoryTxnDto(
    val id: Long = 0,
    @SerializedName("product_id") val productId: Int = 0,
    @SerializedName("product_title") val productTitle: String? = null,
    @SerializedName("action_type") val actionType: String = "",
    @SerializedName("quantity_delta") val quantityDelta: Int = 0,
    @SerializedName("prev_available") val prevAvailable: Int? = null,
    @SerializedName("new_available") val newAvailable: Int? = null,
    val reason: String? = null,
    @SerializedName("actor_name") val actorName: String? = null,
    @SerializedName("created_at") val createdAt: String? = null,
)
data class ProductTimelineResponse(val success: Boolean = false, val timeline: List<InventoryTxnDto> = emptyList())

data class DashboardResponse(
    val success: Boolean = false,
    val range: String = "today",
    val kpis: DashboardKpis = DashboardKpis(),
    @SerializedName("revenue_trend") val revenueTrend: List<TrendPoint> = emptyList(),
    @SerializedName("recent_transactions") val recentTransactions: List<InventoryTxnDto> = emptyList(),
    @SerializedName("synced_at") val syncedAt: String? = null,
)

data class InventorySummary(
    @SerializedName("total_products") val totalProducts: Int = 0,
    @SerializedName("total_variants") val totalVariants: Int = 0,
    @SerializedName("available_stock") val availableStock: Int = 0,
    @SerializedName("reserved_stock") val reservedStock: Int = 0,
    @SerializedName("damaged_stock") val damagedStock: Int = 0,
    @SerializedName("total_stock") val totalStock: Int = 0,
    @SerializedName("low_stock_count") val lowStockCount: Int = 0,
    @SerializedName("out_of_stock_count") val outOfStockCount: Int = 0,
    @SerializedName("inventory_value") val inventoryValue: Double = 0.0,
)

data class AttentionItem(
    val id: Int = 0,
    val title: String = "",
    @SerializedName("product_code") val productCode: String? = null,
    val sku: String? = null,
    val barcode: String? = null,
    @SerializedName("available_stock") val availableStock: Int = 0,
    @SerializedName("min_stock_threshold") val minStockThreshold: Int = 5,
    val price: Double = 0.0,
    val image: String? = null,
)

data class InventoryOverviewResponse(
    val success: Boolean = false,
    val summary: InventorySummary = InventorySummary(),
    @SerializedName("attention_items") val attentionItems: List<AttentionItem> = emptyList(),
    @SerializedName("recent_transactions") val recentTransactions: List<InventoryTxnDto> = emptyList(),
    @SerializedName("synced_at") val syncedAt: String? = null,
)

data class OrderItemDto(
    val id: Int = 0,
    @SerializedName("product_id") val productId: Int? = null,
    val title: String = "",
    val quantity: Int = 1,
    val price: Double = 0.0,
    val sku: String? = null,
    @SerializedName("image_url") val imageUrl: String? = null,
)

data class OrderDto(
    val id: Int = 0,
    @SerializedName("order_id") val orderId: String = "",
    @SerializedName("full_name") val fullName: String = "",
    val mobile: String? = null,
    val address: String? = null,
    val city: String? = null,
    val state: String? = null,
    val pincode: String? = null,
    val subtotal: Double = 0.0,
    @SerializedName("discount_amount") val discountAmount: Double = 0.0,
    @SerializedName("delivery_charge") val deliveryCharge: Double = 0.0,
    val total: Double = 0.0,
    val status: String = "",
    @SerializedName("payment_status") val paymentStatus: String? = null,
    @SerializedName("payment_method") val paymentMethod: String? = null,
    @SerializedName("invoice_number") val invoiceNumber: String? = null,
    @SerializedName("created_at") val createdAt: String? = null,
    val items: List<OrderItemDto> = emptyList(),
)
data class OrdersResponse(val success: Boolean = false, val orders: List<OrderDto> = emptyList())

data class CustomerDto(
    val id: Int = 0,
    val name: String = "",
    val email: String? = null,
    val phone: String? = null,
    @SerializedName("order_count") val orderCount: Int = 0,
    @SerializedName("total_spent") val totalSpent: Double = 0.0,
)
data class CustomersResponse(val success: Boolean = false, val customers: List<CustomerDto> = emptyList())

data class InvoiceDto(
    @SerializedName("db_order_id") val dbOrderId: Int = 0,
    @SerializedName("invoice_number") val invoiceNumber: String? = null,
    @SerializedName("order_id") val orderId: String? = null,
    @SerializedName("full_name") val fullName: String? = null,
    val total: Double = 0.0,
    val status: String? = null,
    @SerializedName("payment_status") val paymentStatus: String? = null,
    @SerializedName("created_at") val createdAt: String? = null,
)
data class InvoicesResponse(val success: Boolean = false, val invoices: List<InvoiceDto> = emptyList())

data class AlertDto(val type: String = "", val title: String = "", val subtitle: String = "", val ts: String = "")
data class AlertsResponse(val success: Boolean = false, val alerts: List<AlertDto> = emptyList())

data class CodeGenRequest(
    @SerializedName("product_id") val productId: Int,
    @SerializedName("variant_id") val variantId: Int? = null,
    @SerializedName("generate_barcode") val generateBarcode: Boolean = true,
    @SerializedName("generate_qr") val generateQr: Boolean = true,
)
data class CodeGenResponse(
    val success: Boolean = false,
    @SerializedName("product_id") val productId: Int = 0,
    val barcode: String? = null,
    @SerializedName("qr_identifier") val qrIdentifier: String? = null,
)

data class AssignCodeRequest(
    @SerializedName("product_id") val productId: Int,
    @SerializedName("code_type") val codeType: String,
    val value: String,
    val reason: String = "Manual mobile assignment",
)

data class DuplicateEntry(val code: String = "", val cnt: Int = 0, val titles: List<String> = emptyList())
data class DuplicatesResponse(
    val success: Boolean = false,
    @SerializedName("duplicate_skus") val duplicateSkus: List<DuplicateEntry> = emptyList(),
    @SerializedName("duplicate_barcodes") val duplicateBarcodes: List<DuplicateEntry> = emptyList(),
)

data class StaffActivityEntry(
    val kind: String = "",
    val ref: String = "",
    val detail: String? = null,
    @SerializedName("actor_name") val actorName: String? = null,
    @SerializedName("created_at") val createdAt: String? = null,
)
data class StaffActivityResponse(val success: Boolean = false, val activity: List<StaffActivityEntry> = emptyList())

data class AiAskRequest(val question: String)
data class AiAskResponse(val success: Boolean = false, val answer: String = "")

data class PackVerifyRequest(val code: String)
data class PackVerifyResponse(
    val success: Boolean = false,
    val matched: Boolean = false,
    val duplicate: Boolean = false,
    val warning: String? = null,
    @SerializedName("verified_qty") val verifiedQty: Int = 0,
    @SerializedName("required_qty") val requiredQty: Int = 0,
)

data class AuditCountItem(val code: String, @SerializedName("physical_qty") val physicalQty: Int)
data class AuditSubmitRequest(@SerializedName("session_name") val sessionName: String, val counts: List<AuditCountItem>)
data class AuditSummary(
    @SerializedName("total_scanned") val totalScanned: Int = 0,
    val matched: Int = 0,
    val discrepancy: Int = 0,
    val unknown: Int = 0,
)
data class AuditSubmitResponse(
    val success: Boolean = false,
    @SerializedName("session_id") val sessionId: Long = 0,
    val summary: AuditSummary = AuditSummary(),
    val note: String? = null,
)
data class AuditSessionRecord(
    val id: Long = 0,
    @SerializedName("session_name") val sessionName: String? = null,
    @SerializedName("total_scanned") val totalScanned: Int = 0,
    @SerializedName("matched_count") val matchedCount: Int = 0,
    @SerializedName("discrepancy_count") val discrepancyCount: Int = 0,
    @SerializedName("unknown_count") val unknownCount: Int = 0,
    @SerializedName("actor_name") val actorName: String? = null,
    @SerializedName("created_at") val createdAt: String? = null,
)
data class AuditHistoryResponse(val success: Boolean = false, val sessions: List<AuditSessionRecord> = emptyList())

data class ReleaseInfo(
    val success: Boolean = false,
    val available: Boolean = false,
    val version: String? = null,
    val tag: String? = null,
    @SerializedName("release_notes") val releaseNotes: String? = null,
    @SerializedName("published_at") val publishedAt: String? = null,
    @SerializedName("apk_url") val apkUrl: String? = null,
    @SerializedName("apk_size") val apkSize: Long = 0L,
    val sha256: String? = null,
)
