package com.shivnoveltynx.business.ui.screens

import android.content.Intent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import com.shivnoveltynx.business.BuildConfig
import com.shivnoveltynx.business.SnnxApp
import com.shivnoveltynx.business.data.model.*
import com.shivnoveltynx.business.printing.LabelGenerator50x25
import com.shivnoveltynx.business.printing.LabelMode
import com.shivnoveltynx.business.ui.components.*
import com.shivnoveltynx.business.ui.theme.MonoColors
import com.shivnoveltynx.business.updater.GitHubReleaseUpdater
import kotlinx.coroutines.launch

@Composable
fun LabelStudioScreen(product: VerifiedProduct, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()

    var mode by remember { mutableStateOf(LabelMode.COMBINED) }
    var copies by remember { mutableStateOf("1") }
    var barcodeVal by remember { mutableStateOf(product.barcode ?: product.sku.ifBlank { product.productCode }) }
    var qrVal by remember { mutableStateOf(product.qrIdentifier ?: "SNXQ-${product.productCode}") }
    var printerMac by remember { mutableStateOf(app.tokenStore.printerMac ?: "") }
    var statusMsg by remember { mutableStateOf<String?>(null) }

    val previewBitmap = remember(barcodeVal, qrVal, mode) {
        LabelGenerator50x25.renderLabelBitmap(
            brand = "SHIV NOVELTY NX",
            productName = product.name,
            priceText = "₹${product.sellingPrice.toInt()}",
            sku = product.sku.ifBlank { product.productCode },
            barcodeValue = barcodeVal,
            qrValue = qrVal,
            mode = mode,
        )
    }

    Column(modifier = Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar(
            title = "Barcode & QR Label",
            subtitle = "Exact Physical Size: 50mm × 25mm",
            leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } },
        )
        LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(LabelMode.COMBINED to "Combined", LabelMode.BARCODE_ONLY to "Barcode", LabelMode.QR_ONLY to "QR Only").forEach { (m, lbl) ->
                        val sel = mode == m
                        Surface(
                            color = if (sel) MonoColors.InkBlack else Color.White,
                            shape = RoundedCornerShape(999.dp),
                            modifier = Modifier.clickable { mode = m },
                        ) { Text(lbl, color = if (sel) Color.White else MonoColors.InkBlack, fontSize = 12.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp)) }
                    }
                }
            }
            item {
                MonoCard(modifier = Modifier.fillMaxWidth()) {
                    Text("Live Thermal Preview (50 mm × 25 mm)", fontSize = 11.sp, color = MonoColors.MutedText, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(10.dp))
                    Image(
                        bitmap = previewBitmap.asImageBitmap(),
                        contentDescription = "50x25mm Label Preview",
                        modifier = Modifier.fillMaxWidth().aspectRatio(2f),
                    )
                    Spacer(Modifier.height(8.dp))
                    Text("BC: $barcodeVal  •  QR: $qrVal", fontFamily = FontFamily.Monospace, fontSize = 11.sp, color = MonoColors.MutedText)
                }
            }
            item {
                MonoCard(modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(value = copies, onValueChange = { copies = it.filter(Char::isDigit) }, label = { Text("Copies") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(value = printerMac, onValueChange = { printerMac = it; app.tokenStore.printerMac = it.trim() }, label = { Text("Bluetooth Thermal Printer MAC (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(12.dp))
                    Button(
                        onClick = {
                            scope.launch {
                                runCatching {
                                    val res = app.api.generateCodes(CodeGenRequest(product.id))
                                    res.body()?.let {
                                        if (!it.barcode.isNullOrBlank()) barcodeVal = it.barcode
                                        if (!it.qrIdentifier.isNullOrBlank()) qrVal = it.qrIdentifier
                                        statusMsg = "Official unique codes synced from backend."
                                    }
                                }.onFailure { statusMsg = "Could not generate codes: ${it.message}" }
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(containerColor = MonoColors.Charcoal),
                        shape = RoundedCornerShape(10.dp),
                    ) { Text("Generate / Sync Unique Barcode & QR") }
                    Spacer(Modifier.height(8.dp))
                    Button(
                        onClick = {
                            runCatching {
                                val file = LabelGenerator50x25.exportExactPdf(ctx, listOf(previewBitmap), copies.toIntOrNull() ?: 1)
                                val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
                                val share = Intent(Intent.ACTION_SEND).apply {
                                    type = "application/pdf"
                                    putExtra(Intent.EXTRA_STREAM, uri)
                                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                }
                                ctx.startActivity(Intent.createChooser(share, "Print / Share 50×25mm Label PDF"))
                                statusMsg = "Exact 50×25 mm PDF generated (zero A4 scaling)."
                            }.onFailure { statusMsg = "PDF export failed: ${it.message}" }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(containerColor = MonoColors.InkBlack),
                        shape = RoundedCornerShape(10.dp),
                    ) { Text("Download & Print 50×25mm PDF") }
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = {
                            if (printerMac.isBlank()) {
                                statusMsg = "Enter paired Bluetooth thermal printer MAC address first."
                                return@OutlinedButton
                            }
                            scope.launch {
                                val tspl = LabelGenerator50x25.buildTspl50x25(
                                    productName = product.name,
                                    priceText = "Rs.${product.sellingPrice.toInt()}",
                                    sku = product.sku.ifBlank { product.productCode },
                                    barcodeValue = barcodeVal,
                                    qrValue = qrVal,
                                    copies = copies.toIntOrNull() ?: 1,
                                    density = app.tokenStore.printerDensity,
                                )
                                LabelGenerator50x25.sendRawToBluetoothPrinter(ctx, printerMac.trim(), tspl)
                                    .onSuccess { statusMsg = "Sent to thermal printer at 50×25mm." }
                                    .onFailure { statusMsg = "Printer error: ${it.message}" }
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(10.dp),
                    ) { Text("Print via Bluetooth Thermal (TSPL2)", color = MonoColors.InkBlack, fontWeight = FontWeight.Bold) }
                    if (statusMsg != null) {
                        Spacer(Modifier.height(8.dp))
                        Text(statusMsg!!, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MonoColors.InkBlack)
                    }
                }
            }
        }
    }
}

@Composable
fun OrdersScreen(onBack: () -> Unit) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()
    var orders by remember { mutableStateOf<List<OrderDto>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var packOrder by remember { mutableStateOf<OrderDto?>(null) }
    var packCode by remember { mutableStateOf("") }
    var packMsg by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { app.api.getOrders() }.getOrNull()?.body()?.let { orders = it }
        loading = false
    }

    Column(modifier = Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Orders", "${orders.size} Shiv Novelty NX orders", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        if (loading) MonoLoadingBox("Loading orders...")
        else LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(orders, key = { it.id }) { o ->
                MonoCard(modifier = Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("#${o.orderId}", fontWeight = FontWeight.Black, fontSize = 14.sp)
                            Text("${o.fullName} · ${o.mobile ?: ""}", fontSize = 12.sp, color = MonoColors.SlateText)
                            Text("Invoice: ${o.invoiceNumber ?: "Pending"}", fontSize = 11.sp, color = MonoColors.MutedText)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("₹${o.total.toInt()}", fontWeight = FontWeight.Black, fontSize = 15.sp)
                            StatusPill(o.status)
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = { packOrder = o; packMsg = null; packCode = "" },
                        shape = RoundedCornerShape(8.dp),
                    ) { Text("Verify Packing Scan", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack) }
                }
            }
        }
    }

    if (packOrder != null) {
        val ord = packOrder!!
        AlertDialog(
            onDismissRequest = { packOrder = null },
            title = { Text("Pack Verification #${ord.orderId}", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = packCode, onValueChange = { packCode = it }, label = { Text("Scan / Enter Barcode or SKU") }, singleLine = true)
                    if (packMsg != null) Text(packMsg!!, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = MonoColors.InkBlack),
                    onClick = {
                        scope.launch {
                            runCatching { app.api.verifyPackItem(ord.id, PackVerifyRequest(packCode.trim())) }
                                .onSuccess { r ->
                                    packMsg = if (r.isSuccessful) "VERIFIED (${r.body()?.verifiedQty}/${r.body()?.requiredQty})" else r.body()?.warning ?: "WRONG PRODUCT — does not match this order!"
                                }
                                .onFailure { packMsg = "Error: ${it.message}" }
                        }
                    },
                ) { Text("Verify Item") }
            },
            dismissButton = { TextButton(onClick = { packOrder = null }) { Text("Close", color = MonoColors.InkBlack) } },
        )
    }
}

@Composable
fun MoreHubScreen(
    onNavigate: (String) -> Unit,
    onLogout: () -> Unit,
) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp

    Column(modifier = Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar(
            title = "Shiv Novelty NX",
            subtitle = "${app.tokenStore.staffName} · ${app.tokenStore.staffRole.uppercase()}",
            leading = {
                Surface(color = Color.White, shape = RoundedCornerShape(999.dp), modifier = Modifier.size(36.dp)) {
                    Box(contentAlignment = Alignment.Center) { Text("S", color = MonoColors.InkBlack, fontWeight = FontWeight.Black, fontSize = 18.sp) }
                }
            },
        )
        LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val menu = listOf(
                Triple("orders", "Orders & Packing Verification", Icons.Outlined.ShoppingBag),
                Triple("customers", "Customers", Icons.Outlined.Group),
                Triple("invoices", "Invoices & Documents", Icons.Outlined.ReceiptLong),
                Triple("alerts", "Notifications & Smart Alerts", Icons.Outlined.Notifications),
                Triple("ai", "AI Business Assistant", Icons.Outlined.AutoAwesome),
                Triple("audit", "Physical Stock Audit Mode", Icons.Outlined.FactCheck),
                Triple("updates", "App Updates (GitHub Releases)", Icons.Outlined.SystemUpdate),
            )
            items(menu) { (route, label, icon) ->
                MonoCard(modifier = Modifier.fillMaxWidth().clickable { onNavigate(route) }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(icon, null, tint = MonoColors.InkBlack, modifier = Modifier.size(22.dp))
                        Spacer(Modifier.width(14.dp))
                        Text(label, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.weight(1f))
                        Icon(Icons.Outlined.ChevronRight, null, tint = MonoColors.MutedText)
                    }
                }
            }
            item {
                Spacer(Modifier.height(10.dp))
                OutlinedButton(
                    onClick = onLogout,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Icon(Icons.Outlined.Logout, null, tint = MonoColors.InkBlack, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Logout", color = MonoColors.InkBlack, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.height(10.dp))
                Text("v${BuildConfig.VERSION_NAME} · Dinesh Global Enterprises Pvt. Ltd.", fontSize = 11.sp, color = MonoColors.MutedText)
            }
        }
    }
}

@Composable
fun CustomersScreen(onBack: () -> Unit) {
    val app = LocalContext.current.applicationContext as SnnxApp
    var list by remember { mutableStateOf<List<CustomerDto>>(emptyList()) }
    LaunchedEffect(Unit) { runCatching { app.api.getCustomers() }.getOrNull()?.body()?.let { list = it } }
    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Customers", "${list.size} registered", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(list, key = { it.id }) { c ->
                MonoCard(Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(c.name, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text(c.phone ?: c.email ?: "—", fontSize = 12.sp, color = MonoColors.MutedText)
                        }
                        Text("${c.orderCount} orders · ₹${c.totalSpent.toInt()}", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                }
            }
        }
    }
}

@Composable
fun InvoicesScreen(onBack: () -> Unit) {
    val app = LocalContext.current.applicationContext as SnnxApp
    var list by remember { mutableStateOf<List<InvoiceDto>>(emptyList()) }
    LaunchedEffect(Unit) { runCatching { app.api.getInvoices() }.getOrNull()?.body()?.let { list = it } }
    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Invoices", "${list.size} documents", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(list, key = { it.id }) { inv ->
                MonoCard(Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(inv.invoiceNumber ?: "Order #${inv.orderId}", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text(inv.fullName ?: "—", fontSize = 12.sp, color = MonoColors.MutedText)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("₹${inv.total.toInt()}", fontWeight = FontWeight.Black, fontSize = 14.sp)
                            StatusPill(inv.paymentStatus ?: "PAID")
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun AlertsScreen(onBack: () -> Unit) {
    val app = LocalContext.current.applicationContext as SnnxApp
    var alerts by remember { mutableStateOf<List<AlertDto>>(emptyList()) }
    LaunchedEffect(Unit) { runCatching { app.api.getAlerts() }.getOrNull()?.body()?.alerts?.let { alerts = it } }
    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Notifications", "Orders, Inventory & System Alerts", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(alerts) { a ->
                MonoCard(Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(a.title, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            Text(a.subtitle, fontSize = 12.sp, color = MonoColors.SlateText)
                        }
                        StatusPill(a.type)
                    }
                }
            }
        }
    }
}

@Composable
fun AiAssistantScreen(onBack: () -> Unit) {
    val app = LocalContext.current.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var messages by remember { mutableStateOf(listOf("AI" to "Ask me about live Shiv Novelty NX stock, orders, low-stock alerts, inventory value, or any SKU.")) }

    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("AI Business Assistant", "Live Shiv Novelty NX Data Only", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(messages) { (role, text) ->
                MonoCard(dark = role == "USER", modifier = Modifier.fillMaxWidth()) {
                    Text(if (role == "USER") "You" else "Assistant", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = if (role == "USER") Color(0xFFA1A1AA) else MonoColors.MutedText)
                    Spacer(Modifier.height(2.dp))
                    Text(text, fontSize = 13.sp, color = if (role == "USER") Color.White else MonoColors.InkBlack)
                }
            }
        }
        Row(Modifier.fillMaxWidth().background(Color.White).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(value = query, onValueChange = { query = it }, placeholder = { Text("Ask business question...") }, singleLine = true, modifier = Modifier.weight(1f))
            Spacer(Modifier.width(8.dp))
            Button(
                colors = ButtonDefaults.buttonColors(containerColor = MonoColors.InkBlack),
                onClick = {
                    val q = query.trim()
                    if (q.isBlank()) return@Button
                    messages = messages + ("USER" to q)
                    query = ""
                    scope.launch {
                        val ans = runCatching { app.api.askAi(AiAskRequest(q)).body()?.answer }.getOrNull() ?: "Unable to reach backend."
                        messages = messages + ("AI" to ans)
                    }
                },
            ) { Text("Ask") }
        }
    }
}

@Composable
fun AuditModeScreen(onBack: () -> Unit) {
    val app = LocalContext.current.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf("") }
    var qty by remember { mutableStateOf("1") }
    var counts by remember { mutableStateOf<List<AuditCountItem>>(emptyList()) }
    var reportText by remember { mutableStateOf<String?>(null) }

    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Inventory Audit Mode", "Compare physical count vs system stock", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            MonoCard(Modifier.fillMaxWidth()) {
                OutlinedTextField(value = code, onValueChange = { code = it }, label = { Text("Barcode / SKU") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Spacer(Modifier.height(6.dp))
                OutlinedTextField(value = qty, onValueChange = { qty = it.filter(Char::isDigit) }, label = { Text("Physical Count") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            if (code.isNotBlank()) {
                                counts = counts + AuditCountItem(code.trim(), qty.toIntOrNull() ?: 0)
                                code = ""; qty = "1"
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = MonoColors.Charcoal),
                        modifier = Modifier.weight(1f),
                    ) { Text("Add Entry (${counts.size})") }
                    Button(
                        onClick = {
                            scope.launch {
                                val res = runCatching { app.api.submitAudit(AuditSubmitRequest("Mobile Audit", counts)).body() }.getOrNull()
                                reportText = if (res?.success == true) "Saved! Scanned: ${res.summary.totalScanned}, Matched: ${res.summary.matched}, Discrepancies: ${res.summary.discrepancy}, Unknown: ${res.summary.unknown}. ${res.note ?: ""}" else "Submit failed."
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = MonoColors.InkBlack),
                        enabled = counts.isNotEmpty(),
                        modifier = Modifier.weight(1f),
                    ) { Text("Generate Report") }
                }
            }
            if (reportText != null) MonoCard(dark = true, modifier = Modifier.fillMaxWidth()) { Text(reportText!!, color = Color.White, fontSize = 13.sp) }
        }
    }
}

@Composable
fun UpdatesScreen(onBack: () -> Unit) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()
    var release by remember { mutableStateOf<ReleaseInfo?>(null) }
    var status by remember { mutableStateOf("Tap Check for Updates to query GitHub Releases.") }
    var downloading by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("App Updates", "Current Version: v${BuildConfig.VERSION_NAME}", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            MonoCard(Modifier.fillMaxWidth()) {
                Text("GitHub Releases Signed Updater", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Spacer(Modifier.height(6.dp))
                Text(status, fontSize = 13.sp, color = MonoColors.SlateText)
                Spacer(Modifier.height(12.dp))
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = MonoColors.InkBlack),
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        scope.launch {
                            status = "Checking GitHub Releases..."
                            val rel = runCatching { app.api.checkLatestRelease().body() }.getOrNull()
                            release = rel
                            status = when {
                                rel == null || !rel.available -> "No newer signed release published yet."
                                GitHubReleaseUpdater.isNewerVersion(rel.version) -> "Update available: v${rel.version}\n${rel.releaseNotes.orEmpty()}"
                                else -> "You are up to date (v${BuildConfig.VERSION_NAME})."
                            }
                        }
                    },
                ) { Text("Check for Updates") }
                if (release?.available == true && GitHubReleaseUpdater.isNewerVersion(release?.version)) {
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        enabled = !downloading,
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            downloading = true
                            status = "Downloading & verifying SHA-256 + signing certificate..."
                            scope.launch {
                                GitHubReleaseUpdater.downloadAndVerifyApk(ctx, release!!)
                                    .onSuccess { file ->
                                        status = "Verified! Opening Android installer..."
                                        GitHubReleaseUpdater.launchInstaller(ctx, file)
                                    }
                                    .onFailure { status = "Update rejected: ${it.message}" }
                                downloading = false
                            }
                        },
                    ) { Text(if (downloading) "Verifying..." else "Download & Install Update", color = MonoColors.InkBlack, fontWeight = FontWeight.Bold) }
                }
            }
        }
    }
}
