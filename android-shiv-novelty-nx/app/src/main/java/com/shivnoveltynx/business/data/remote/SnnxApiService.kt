package com.shivnoveltynx.business.data.remote

import com.shivnoveltynx.business.data.model.*
import okhttp3.MultipartBody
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

    // ── Categories & Full Product CRUD + Photo Upload ───────────────────────
    @GET("snnx-app/categories")
    suspend fun getCategories(): Response<CategoriesResponse>

    @GET("snnx-app/products")
    suspend fun getProducts(@Query("search") search: String? = null): Response<ProductsResponse>

    @GET("snnx-app/products/{id}")
    suspend fun getProductDetail(@Path("id") id: Int): Response<ProductDetailResponse>

    @POST("snnx-app/products")
    suspend fun createProduct(@Body body: SaveProductRequest): Response<ProductDetailResponse>

    @PUT("snnx-app/products/{id}")
    suspend fun updateProduct(@Path("id") id: Int, @Body body: SaveProductRequest): Response<ProductDetailResponse>

    @Multipart
    @POST("snnx-app/products/{id}/image")
    suspend fun uploadProductImage(
        @Path("id") id: Int,
        @Part image: MultipartBody.Part,
    ): Response<UploadImageResponse>

    @DELETE("snnx-app/products/{id}")
    suspend fun deleteProduct(@Path("id") id: Int): Response<Map<String, Any>>

    // ── Inventory Overview, Actions & Movement Timeline ─────────────────────
    @GET("snnx-app/inventory/overview")
    suspend fun getInventoryOverview(): Response<InventoryOverviewResponse>

    @POST("snnx-app/inventory/action")
    suspend fun inventoryAction(@Body body: InventoryActionRequest): Response<InventoryActionResponse>

    @GET("snnx-app/products/{id}/timeline")
    suspend fun getProductTimeline(@Path("id") id: Int): Response<ProductTimelineResponse>

    // ── Codes, Duplicates, Audits & Staff Activity ──────────────────────────
    @POST("snnx-app/codes/generate")
    suspend fun generateCodes(@Body body: CodeGenRequest): Response<CodeGenResponse>

    @POST("snnx-app/codes/assign")
    suspend fun assignCode(@Body body: AssignCodeRequest): Response<Map<String, Any>>

    @GET("snnx-app/duplicates")
    suspend fun getDuplicates(): Response<DuplicatesResponse>

    @POST("snnx-app/audit/submit")
    suspend fun submitAudit(@Body body: AuditSubmitRequest): Response<AuditSubmitResponse>

    @GET("snnx-app/audit/history")
    suspend fun getAuditHistory(): Response<AuditHistoryResponse>

    @GET("snnx-app/staff-activity")
    suspend fun getStaffActivity(): Response<StaffActivityResponse>

    // ── Orders, Packing Verification, Customers & Invoices ──────────────────
    @GET("snnx-app/orders")
    suspend fun getOrders(@Query("status") status: String? = null): Response<OrdersResponse>

    @PATCH("snnx-app/orders/{id}/status")
    suspend fun updateOrderStatus(
        @Path("id") id: Int,
        @Body body: Map<String, String>,
    ): Response<Map<String, Any>>

    @POST("snnx-app/orders/{id}/verify-pack")
    suspend fun verifyPackItem(
        @Path("id") orderId: Int,
        @Body body: PackVerifyRequest,
    ): Response<PackVerifyResponse>

    @GET("snnx-app/customers")
    suspend fun getCustomers(): Response<CustomersResponse>

    @GET("snnx-app/invoices")
    suspend fun getInvoices(): Response<InvoicesResponse>

    @GET("mobile/invoices/{id}/pdf")
    @Streaming
    suspend fun downloadInvoicePdf(@Path("id") dbOrderId: Int): Response<ResponseBody>

    // ── Alerts, AI Business Assistant & GitHub Signed APK Updates ───────────
    @GET("snnx-app/alerts")
    suspend fun getAlerts(): Response<AlertsResponse>

    @POST("snnx-app/ai/ask")
    suspend fun askAi(@Body body: AiAskRequest): Response<AiAskResponse>

    @GET("snnx-app/releases/latest")
    suspend fun checkLatestRelease(): Response<ReleaseInfo>
}
