package com.shivnoveltynx.business.ui.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.OptIn
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import coil.compose.AsyncImage
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.shivnoveltynx.business.BuildConfig
import com.shivnoveltynx.business.SnnxApp
import com.shivnoveltynx.business.data.local.CachedProductEntity
import com.shivnoveltynx.business.data.local.PendingStockActionEntity
import com.shivnoveltynx.business.data.model.InventoryActionRequest
import com.shivnoveltynx.business.data.model.VerifiedProduct
import com.shivnoveltynx.business.ui.components.MonoCard
import com.shivnoveltynx.business.ui.components.StatusPill
import com.shivnoveltynx.business.ui.theme.MonoColors
import com.shivnoveltynx.business.ui.theme.monoInputColors
import com.shivnoveltynx.business.ui.theme.monoOutlinedBorder
import com.shivnoveltynx.business.ui.theme.monoOutlinedButtonColors
import com.shivnoveltynx.business.ui.theme.monoPrimaryButtonColors
import kotlinx.coroutines.launch
import java.util.UUID
import java.util.concurrent.Executors

data class ScanSessionEntry(
    val code: String,
    val title: String,
    val status: String,
    val stock: Int?,
    val offline: Boolean = false,
)

@OptIn(ExperimentalGetImage::class)
@Composable
fun ScannerScreen(
    onOpenLabelStudio: (VerifiedProduct) -> Unit,
) {
    val ctx = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()

    var hasCameraPerm by remember {
        mutableStateOf(ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
    }
    val permLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        hasCameraPerm = granted
    }
    LaunchedEffect(Unit) {
        if (!hasCameraPerm) permLauncher.launch(Manifest.permission.CAMERA)
    }

    var torchOn by remember { mutableStateOf(false) }
    var useFront by remember { mutableStateOf(false) }
    var continuousMode by remember { mutableStateOf(false) }
    var modeFilter by remember { mutableStateOf("ALL") } // ALL, BARCODE, QR
    var manualCode by remember { mutableStateOf("") }
    var lastCode by remember { mutableStateOf("") }
    var lastScanMs by remember { mutableStateOf(0L) }
    var loading by remember { mutableStateOf(false) }
    var cameraControlRef by remember { mutableStateOf<CameraControl?>(null) }

    var activeProduct by remember { mutableStateOf<VerifiedProduct?>(null) }
    var isOfflineResult by remember { mutableStateOf(false) }
    var notFoundMessage by remember { mutableStateOf<String?>(null) }
    var sessionHistory by remember { mutableStateOf<List<ScanSessionEntry>>(emptyList()) }
    var showActionDialog by remember { mutableStateOf<String?>(null) }
    var actionQty by remember { mutableStateOf("1") }
    var actionReason by remember { mutableStateOf("") }
    var snackMsg by remember { mutableStateOf<String?>(null) }

    fun verifyCode(codeRaw: String) {
        val code = codeRaw.trim()
        if (code.isBlank()) return
        val now = System.currentTimeMillis()
        if (code == lastCode && now - lastScanMs < 1800) return
        lastCode = code
        lastScanMs = now
        loading = true
        notFoundMessage = null
        isOfflineResult = false

        runCatching {
            val vib = ctx.getSystemService(android.content.Context.VIBRATOR_SERVICE) as? Vibrator
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vib?.vibrate(VibrationEffect.createOneShot(45, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vib?.vibrate(45)
            }
        }

        scope.launch {
            try {
                val res = app.api.scanProduct(code, mode = if (continuousMode) "continuous" else "single")
                if (res.isSuccessful && res.body()?.product != null) {
                    val p = res.body()!!.product!!
                    activeProduct = p
                    // Cache locally for offline barcode lookup
                    app.offlineDb.productDao().upsertAll(
                        listOf(
                            CachedProductEntity(
                                id = p.id, name = p.name, sku = p.sku, barcode = p.barcode,
                                qrIdentifier = p.qrIdentifier, productCode = p.productCode,
                                category = p.category, sellingPrice = p.sellingPrice, mrp = p.mrp,
                                availableStock = p.availableStock, reservedStock = p.reservedStock,
                                damagedStock = p.damagedStock, totalStock = p.totalStock,
                                locationLabel = listOfNotNull(p.location?.storageLocation, p.location?.shelfCode, p.location?.rackCode).filter { it.isNotBlank() }.joinToString(" / "),
                                imageUrl = p.image, availabilityStatus = p.availabilityStatus,
                                syncedAtMs = System.currentTimeMillis(),
                            )
                        )
                    )
                    sessionHistory = listOf(ScanSessionEntry(code, p.name, p.availabilityStatus, p.availableStock)) + sessionHistory.take(49)
                } else {
                    activeProduct = null
                    notFoundMessage = res.body()?.message ?: "NOT FOUND: No Shiv Novelty NX product matches '$code'."
                    sessionHistory = listOf(ScanSessionEntry(code, "Unknown Product", "NOT FOUND", null)) + sessionHistory.take(49)
                }
            } catch (_: Exception) {
                // Controlled offline fallback — ALWAYS marked potentially outdated!
                val cached = app.offlineDb.productDao().findByCode(code)
                if (cached != null) {
                    isOfflineResult = true
                    activeProduct = VerifiedProduct(
                        id = cached.id, name = cached.name, sku = cached.sku,
                        barcode = cached.barcode, qrIdentifier = cached.qrIdentifier,
                        productCode = cached.productCode, category = cached.category,
                        sellingPrice = cached.sellingPrice, mrp = cached.mrp,
                        availableStock = cached.availableStock, reservedStock = cached.reservedStock,
                        damagedStock = cached.damagedStock, totalStock = cached.totalStock,
                        image = cached.imageUrl, availabilityStatus = cached.availabilityStatus,
                        syncedAt = "OFFLINE CACHE",
                    )
                    sessionHistory = listOf(ScanSessionEntry(code, cached.name, cached.availabilityStatus, cached.availableStock, offline = true)) + sessionHistory.take(49)
                } else {
                    activeProduct = null
                    notFoundMessage = "Offline & not found in local cache: '$code'"
                }
            } finally {
                loading = false
            }
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(MonoColors.InkBlack)) {
        if (hasCameraPerm) {
            key(useFront, modeFilter) {
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { context ->
                        val previewView = PreviewView(context)
                        val providerFuture = ProcessCameraProvider.getInstance(context)
                        val executor = Executors.newSingleThreadExecutor()
                        val formats = when (modeFilter) {
                            "QR" -> intArrayOf(Barcode.FORMAT_QR_CODE)
                            "BARCODE" -> intArrayOf(
                                Barcode.FORMAT_CODE_128, Barcode.FORMAT_CODE_39, Barcode.FORMAT_EAN_13,
                                Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A, Barcode.FORMAT_UPC_E, Barcode.FORMAT_ITF
                            )
                            else -> intArrayOf(
                                Barcode.FORMAT_QR_CODE, Barcode.FORMAT_CODE_128, Barcode.FORMAT_CODE_39,
                                Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A,
                                Barcode.FORMAT_UPC_E, Barcode.FORMAT_ITF
                            )
                        }
                        val scanner = BarcodeScanning.getClient(
                            BarcodeScannerOptions.Builder().setBarcodeFormats(formats.first(), *formats.drop(1).toIntArray()).build()
                        )
                        providerFuture.addListener({
                            val provider = providerFuture.get()
                            val preview = Preview.Builder().build().also {
                                it.surfaceProvider = previewView.surfaceProvider
                            }
                            val analysis = ImageAnalysis.Builder()
                                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                                .build().apply {
                                    setAnalyzer(executor) { proxy ->
                                        val mediaImage = proxy.image
                                        if (mediaImage != null && (continuousMode || activeProduct == null)) {
                                            val input = InputImage.fromMediaImage(mediaImage, proxy.imageInfo.rotationDegrees)
                                            scanner.process(input)
                                                .addOnSuccessListener { codes ->
                                                    codes.firstOrNull()?.rawValue?.let { value ->
                                                        verifyCode(value)
                                                    }
                                                }
                                                .addOnCompleteListener { proxy.close() }
                                        } else {
                                            proxy.close()
                                        }
                                    }
                                }
                            provider.unbindAll()
                            val cam = provider.bindToLifecycle(
                                lifecycleOwner,
                                if (useFront) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA,
                                preview,
                                analysis,
                            )
                            cameraControlRef = cam.cameraControl
                            cam.cameraControl.enableTorch(torchOn)
                        }, ContextCompat.getMainExecutor(context))
                        previewView
                    },
                )
            }
        } else {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Button(
                    onClick = { permLauncher.launch(Manifest.permission.CAMERA) },
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = MonoColors.InkBlack),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Text("Grant Camera Permission", fontWeight = FontWeight.Bold)
                }
            }
        }

        // Top controls bar
        Column(modifier = Modifier.fillMaxWidth().statusBarsPadding().padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("SCAN & VERIFY", color = Color.White, fontWeight = FontWeight.Black, fontSize = 14.sp, modifier = Modifier.weight(1f))
                IconButton(
                    onClick = { torchOn = !torchOn; cameraControlRef?.enableTorch(torchOn) },
                    modifier = Modifier.background(Color.Black.copy(alpha = 0.6f), CircleShape),
                ) { Icon(if (torchOn) Icons.Outlined.FlashOn else Icons.Outlined.FlashOff, null, tint = Color.White) }
                IconButton(
                    onClick = { useFront = !useFront },
                    modifier = Modifier.background(Color.Black.copy(alpha = 0.6f), CircleShape),
                ) { Icon(Icons.Outlined.Cameraswitch, null, tint = Color.White) }
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                listOf("ALL", "BARCODE", "QR").forEach { m ->
                    val sel = modeFilter == m
                    Surface(
                        color = if (sel) Color.White else Color.Black.copy(alpha = 0.6f),
                        shape = RoundedCornerShape(999.dp),
                        modifier = Modifier.clickable { modeFilter = m },
                    ) {
                        Text(m, color = if (sel) MonoColors.InkBlack else Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
                    }
                }
                Spacer(Modifier.weight(1f))
                Surface(
                    color = if (continuousMode) Color.White else Color.Black.copy(alpha = 0.6f),
                    shape = RoundedCornerShape(999.dp),
                    modifier = Modifier.clickable { continuousMode = !continuousMode },
                ) {
                    Text(
                        if (continuousMode) "CONTINUOUS: ON" else "SINGLE SCAN",
                        color = if (continuousMode) MonoColors.InkBlack else Color.White,
                        fontSize = 10.sp, fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
                    )
                }
            }
            Spacer(Modifier.height(8.dp))
            // Manual SKU/Barcode entry fallback
            Row(
                modifier = Modifier.fillMaxWidth().background(Color.White.copy(alpha = 0.94f), RoundedCornerShape(10.dp)).padding(horizontal = 10.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedTextField(
                    value = manualCode,
                    onValueChange = { manualCode = it },
                    placeholder = { Text("Enter Barcode / QR / SKU", fontSize = 12.sp) },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = MonoColors.InkBlack,
                        unfocusedTextColor = MonoColors.InkBlack,
                        focusedContainerColor = Color.Transparent,
                        unfocusedContainerColor = Color.Transparent,
                        focusedBorderColor = Color.Transparent,
                        unfocusedBorderColor = Color.Transparent,
                        focusedPlaceholderColor = MonoColors.MutedText,
                        unfocusedPlaceholderColor = MonoColors.MutedText,
                        cursorColor = MonoColors.InkBlack,
                    ),
                )
                Button(
                    onClick = { verifyCode(manualCode); manualCode = "" },
                    colors = monoPrimaryButtonColors(),
                    shape = RoundedCornerShape(8.dp),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                ) { Text("Verify", fontSize = 12.sp, fontWeight = FontWeight.Bold) }
            }
        }

        // Scanning Reticle
        if (activeProduct == null && !loading) {
            Box(
                modifier = Modifier.align(Alignment.Center).size(240.dp)
                    .border(2.dp, Color.White, RoundedCornerShape(16.dp))
            )
        }

        // Bottom Verification Panel or Session Summary
        Column(modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(12.dp)) {
            if (loading) {
                MonoCard { Text("Verifying with Shiv Novelty NX server...", fontWeight = FontWeight.Bold, fontSize = 13.sp) }
            } else if (notFoundMessage != null && activeProduct == null) {
                MonoCard(dark = true) {
                    StatusPill("NOT FOUND")
                    Spacer(Modifier.height(8.dp))
                    Text(notFoundMessage!!, color = Color.White, fontSize = 13.sp)
                    Spacer(Modifier.height(8.dp))
                    TextButton(onClick = { notFoundMessage = null }) { Text("Scan Again", color = Color.White, fontWeight = FontWeight.Bold) }
                }
            } else if (activeProduct != null) {
                val p = activeProduct!!
                Surface(
                    color = Color.White,
                    contentColor = MonoColors.InkBlack,
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, MonoColors.Hairline),
                    modifier = Modifier.fillMaxWidth().heightIn(max = 460.dp),
                ) {
                    LazyColumn(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        item {
                            if (isOfflineResult) {
                                Surface(color = MonoColors.InkBlack, shape = RoundedCornerShape(8.dp), modifier = Modifier.fillMaxWidth()) {
                                    Text(
                                        "OFFLINE CACHE — Stock may be outdated. Will sync when online.",
                                        color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(8.dp),
                                    )
                                }
                                Spacer(Modifier.height(6.dp))
                            }
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                AsyncImage(
                                    model = p.image,
                                    contentDescription = p.name,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.size(68.dp).background(MonoColors.SoftGrey, RoundedCornerShape(10.dp)),
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        StatusPill(p.availabilityStatus)
                                        Text(p.visibilityStatus, fontSize = 9.sp, fontWeight = FontWeight.Bold, color = MonoColors.MutedText)
                                    }
                                    Spacer(Modifier.height(4.dp))
                                    Text(p.name, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, maxLines = 2)
                                    Text("SKU: ${p.sku}  •  ID: ${p.productCode}", fontFamily = FontFamily.Monospace, fontSize = 11.sp, color = MonoColors.MutedText)
                                }
                                IconButton(onClick = { activeProduct = null }) { Icon(Icons.Outlined.Close, null, tint = MonoColors.InkBlack) }
                            }
                        }
                        item {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                MiniKpi("Total", "${p.totalStock}", Modifier.weight(1f))
                                MiniKpi("Available", "${p.availableStock}", Modifier.weight(1f))
                                MiniKpi("Reserved", "${p.reservedStock}", Modifier.weight(1f))
                                MiniKpi("Damaged", "${p.damagedStock}", Modifier.weight(1f))
                            }
                        }
                        item {
                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                DetailRow("Category", p.category)
                                DetailRow("Selling / MRP", "₹${p.sellingPrice.toInt()} / ₹${p.mrp.toInt()}")
                                DetailRow("Units Sold", "${p.unitsSold}")
                                DetailRow("Barcode", p.barcode ?: "Not Assigned")
                                DetailRow("QR ID", p.qrIdentifier ?: "Not Assigned")
                                DetailRow("Location", "${p.location?.storageLocation ?: "Main Store"} (WH: ${p.warehouseStock} · Store: ${p.storeStock})")
                                DetailRow("Last Synced", p.lastInventoryUpdate ?: p.syncedAt ?: "—")
                            }
                        }
                        item {
                            // Authorized Quick Inventory Actions
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                QuickBtn("Add +", Modifier.weight(1f)) { showActionDialog = "add" }
                                QuickBtn("Reduce -", Modifier.weight(1f)) { showActionDialog = "reduce" }
                                QuickBtn("Correct", Modifier.weight(1f)) { showActionDialog = "correct" }
                                QuickBtn("Damaged", Modifier.weight(1f)) { showActionDialog = "mark_damaged" }
                            }
                            Spacer(Modifier.height(6.dp))
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                OutlinedButton(
                                    onClick = { onOpenLabelStudio(p) },
                                    colors = monoOutlinedButtonColors(),
                                    border = monoOutlinedBorder(),
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(8.dp),
                                ) { Text("Print 50×25mm", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack) }
                                OutlinedButton(
                                    onClick = {
                                        val url = "${BuildConfig.WEBSITE_URL}/product/${p.productCode.ifBlank { p.id.toString() }}"
                                        ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                    },
                                    colors = monoOutlinedButtonColors(),
                                    border = monoOutlinedBorder(),
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(8.dp),
                                ) { Text("Open Website", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack) }
                            }
                        }
                    }
                }
            } else if (sessionHistory.isNotEmpty()) {
                MonoCard {
                    val found = sessionHistory.count { it.status != "NOT FOUND" }
                    val lowOrOut = sessionHistory.count { it.status in listOf("LOW STOCK", "OUT OF STOCK") }
                    Text("Session: ${sessionHistory.size} scanned · $found found · $lowOrOut low/out", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(6.dp))
                    sessionHistory.take(3).forEach { h ->
                        Row(Modifier.fillMaxWidth().padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(h.title, fontSize = 12.sp, modifier = Modifier.weight(1f), maxLines = 1)
                            StatusPill(h.status)
                        }
                    }
                }
            }
            if (snackMsg != null) {
                Spacer(Modifier.height(6.dp))
                Surface(color = MonoColors.InkBlack, shape = RoundedCornerShape(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Text(snackMsg!!, color = Color.White, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
                }
            }
        }
    }

    // Confirmed inventory action dialog (NEVER lets a scan alone modify inventory!)
    if (showActionDialog != null && activeProduct != null) {
        val action = showActionDialog!!
        val prod = activeProduct!!
        AlertDialog(
            onDismissRequest = { showActionDialog = null },
            containerColor = Color.White,
            titleContentColor = MonoColors.InkBlack,
            textContentColor = MonoColors.InkBlack,
            title = { Text("Confirm Stock ${action.replace('_', ' ').uppercase()}", fontWeight = FontWeight.Bold, fontSize = 16.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("${prod.name} (Current: ${prod.availableStock})", fontSize = 13.sp, color = MonoColors.SlateText)
                    OutlinedTextField(value = actionQty, onValueChange = { actionQty = it.filter(Char::isDigit) }, label = { Text("Quantity") }, colors = monoInputColors(), singleLine = true)
                    OutlinedTextField(value = actionReason, onValueChange = { actionReason = it }, label = { Text("Reason / Note") }, colors = monoInputColors(), singleLine = true)
                }
            },
            confirmButton = {
                Button(
                    colors = monoPrimaryButtonColors(),
                    onClick = {
                        val qty = actionQty.toIntOrNull() ?: 0
                        val clientTxnId = UUID.randomUUID().toString()
                        showActionDialog = null
                        scope.launch {
                            try {
                                val res = app.api.inventoryAction(
                                    InventoryActionRequest(
                                        productId = prod.id,
                                        variantId = prod.matchedVariantId,
                                        action = action,
                                        quantity = qty,
                                        reason = actionReason.ifBlank { "Verified mobile scan $action" },
                                        clientTxnId = clientTxnId,
                                    )
                                )
                                if (res.isSuccessful && res.body()?.product != null) {
                                    activeProduct = res.body()!!.product
                                    snackMsg = "Stock updated & logged in audit ledger."
                                } else {
                                    snackMsg = "Update failed: ${res.message()}"
                                }
                            } catch (_: Exception) {
                                // Queue for safe offline sync with idempotent clientTxnId
                                app.offlineDb.pendingActionDao().enqueue(
                                    PendingStockActionEntity(clientTxnId, prod.id, prod.matchedVariantId, action, qty, actionReason, null, System.currentTimeMillis())
                                )
                                snackMsg = "Offline — queued safely for automatic sync when online."
                            }
                            actionQty = "1"
                            actionReason = ""
                        }
                    },
                ) { Text("Confirm") }
            },
            dismissButton = { TextButton(onClick = { showActionDialog = null }) { Text("Cancel", color = MonoColors.InkBlack) } },
        )
    }
}

@Composable
private fun MiniKpi(label: String, value: String, modifier: Modifier) {
    Surface(color = MonoColors.SoftGrey, shape = RoundedCornerShape(8.dp), modifier = modifier) {
        Column(modifier = Modifier.padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(value, fontWeight = FontWeight.Black, fontSize = 15.sp, color = MonoColors.InkBlack)
            Text(label, fontSize = 10.sp, color = MonoColors.MutedText)
        }
    }
}

@Composable
private fun DetailRow(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth()) {
        Text(label, fontSize = 12.sp, color = MonoColors.MutedText, modifier = Modifier.width(104.dp))
        Text(value, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MonoColors.InkBlack, modifier = Modifier.weight(1f))
    }
}

@Composable
private fun QuickBtn(label: String, modifier: Modifier, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        modifier = modifier,
        colors = monoPrimaryButtonColors(),
        shape = RoundedCornerShape(8.dp),
        contentPadding = PaddingValues(horizontal = 4.dp, vertical = 8.dp),
    ) { Text(label, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1) }
}
