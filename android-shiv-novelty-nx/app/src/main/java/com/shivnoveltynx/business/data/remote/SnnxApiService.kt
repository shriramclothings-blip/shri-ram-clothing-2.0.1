package com.shivnoveltynx.business.data.remote

import com.shivnoveltynx.business.data.model.*
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.http.*

interface SnnxApiService {
    // ── Auth (centralized multi-tenant mobile auth) ─────────────────────────
    @POST("mobile/auth/login")
    suspend fun login(@Body body: LoginRequest): Response<LoginResponse>

    @GET("mobile/auth/me")
    suspend fun getMe(): Response<Map<String, Any>>

    // ── Dashboard & Analytics ───────────────────────────────────────────────
    @GET("snnx-app/dashboard")
    suspend fun getDashboard(@Query("range") range: String = "today"): Response<DashboardResponse>

    // ── Barcode / QR Instant Product Verification ───────────────────────────
    @GET("snnx-app/scan/{code}")
    suspend fun scanProduct(
        @Path("code", encoded = false) code: String,
        @Query("mode") mode: String = "single",
    ): Response<ScanResponse>

    // ── Inventory Overview & Atomic Stock Actions ───────────────────────────
    @GET("snnx-app/inventory/overview")
    suspend fun getInventoryOverview(): Response<InventoryOverviewResponse>

    @POST("snnx-app/inventory/action")
    suspend fun inventoryAction(@Body body: InventoryActionRequest): Response<InventoryActionResponse>

    @GET("snnx-app/products/{id}/timeline")
    suspend fun getProductTimeline(@Path("id") id: Int): Response<Map<String, Any>>

    // ── Codes, Audits & Order Packing Verification ──────────────────────────
    @POST("snnx-app/codes/generate")
    suspend fun generateCodes(@Body body: CodeGenRequest): Response<CodeGenResponse>

    @POST("snnx-app/audit/submit")
    suspend fun submitAudit(@Body body: AuditSubmitRequest): Response<AuditSubmitResponse>

    @POST("snnx-app/orders/{id}/verify-pack")
    suspend fun verifyPackItem(
        @Path("id") orderId: Int,
        @Body body: PackVerifyRequest,
    ): Response<PackVerifyResponse>

    // ── Products, Orders, Customers, Invoices (reused centralized endpoints) ─
    @GET("mobile/products")
    suspend fun getProducts(@Query("search") search: String? = null): Response<List<ProductListItem>>

    @GET("mobile/orders")
    suspend fun getOrders(@Query("status") status: String? = null): Response<List<OrderDto>>

    @PATCH("mobile/orders/{id}")
    suspend fun updateOrderStatus(
        @Path("id") id: Int,
        @Body body: Map<String, String>,
    ): Response<Map<String, Any>>

    @GET("mobile/customers")
    suspend fun getCustomers(): Response<List<CustomerDto>>

    @GET("mobile/invoices")
    suspend fun getInvoices(): Response<List<InvoiceDto>>

    @GET("mobile/invoices/{id}/pdf")
    @Streaming
    suspend fun downloadInvoicePdf(@Path("id") id: Int): Response<ResponseBody>

    // ── Alerts, AI Business Assistant & GitHub Signed APK Updates ───────────
    @GET("snnx-app/alerts")
    suspend fun getAlerts(): Response<AlertsResponse>

    @POST("snnx-app/ai/ask")
    suspend fun askAi(@Body body: AiAskRequest): Response<AiAskResponse>

    @GET("snnx-app/releases/latest")
    suspend fun checkLatestRelease(): Response<ReleaseInfo>
}
