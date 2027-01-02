package com.shivnoveltynx.business.ui.screens

import android.content.Intent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import com.shivnoveltynx.business.BuildConfig
import com.shivnoveltynx.business.R
import com.shivnoveltynx.business.SnnxApp
import com.shivnoveltynx.business.data.model.*
import com.shivnoveltynx.business.printing.LabelGenerator50x25
import com.shivnoveltynx.business.printing.LabelMode
import com.shivnoveltynx.business.ui.components.*
import com.shivnoveltynx.business.ui.theme.MonoColors
import com.shivnoveltynx.business.ui.theme.monoInputColors
import com.shivnoveltynx.business.ui.theme.monoOutlinedBorder
import com.shivnoveltynx.business.ui.theme.monoOutlinedButtonColors
import com.shivnoveltynx.business.ui.theme.monoPrimaryButtonColors
import com.shivnoveltynx.business.ui.theme.monoSecondaryButtonColors
import com.shivnoveltynx.business.updater.GitHubReleaseUpdater
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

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
                    Image(bitmap = previewBitmap.asImageBitmap(), contentDescription = "50x25mm Label Preview", modifier = Modifier.fillMaxWidth().aspectRatio(2f))
                    Spacer(Modifier.height(8.dp))
                    Text("BC: $barcodeVal  •  QR: $qrVal", fontFamily = FontFamily.Monospace, fontSize = 11.sp, color = MonoColors.MutedText)
                }
            }
            item {
                MonoCard(modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(value = barcodeVal, onValueChange = { barcodeVal = it }, label = { Text("Barcode Value") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(value = qrVal, onValueChange = { qrVal = it }, label = { Text("QR Identifier") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(value = copies, onValueChange = { copies = it.filter(Char::isDigit) }, label = { Text("Copies") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(value = printerMac, onValueChange = { printerMac = it; app.tokenStore.printerMac = it.trim() }, label = { Text("Bluetooth Thermal Printer MAC") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                scope.launch {
                                    runCatching {
                                        val res = app.api.generateCodes(CodeGenRequest(product.id))
                                        res.body()?.let {
                                            if (!it.barcode.isNullOrBlank()) barcodeVal = it.barcode
                                            if (!it.qrIdentifier.isNullOrBlank()) qrVal = it.qrIdentifier
                                            statusMsg = "Unique barcode & QR synced."
                                        }
                                    }.onFailure { statusMsg = "Error: ${it.message}" }
                                }
                            },
                            modifier = Modifier.weight(1f),
                            colors = monoSecondaryButtonColors(),
                            shape = RoundedCornerShape(10.dp),
                        ) { Text("Auto-Generate", fontSize = 12.sp, fontWeight = FontWeight.Bold) }
                        OutlinedButton(
                            onClick = {
                                scope.launch {
                                    runCatching {
                                        val res = app.api.assignCode(AssignCodeRequest(product.id, "barcode", barcodeVal.trim()))
                                        statusMsg = if (res.isSuccessful) "Barcode saved & audited." else "Rejected (${res.code()}): duplicate barcode!"
                                    }.onFailure { statusMsg = "Error: ${it.message}" }
                                }
                            },
                            colors = monoOutlinedButtonColors(),
                            border = monoOutlinedBorder(),
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(10.dp),
                        ) { Text("Save Barcode", fontSize = 12.sp, color = MonoColors.InkBlack, fontWeight = FontWeight.Bold) }
                    }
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
                                statusMsg = "Exact 50×25 mm PDF exported."
                            }.onFailure { statusMsg = "PDF error: ${it.message}" }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        colors = monoPrimaryButtonColors(),
                        shape = RoundedCornerShape(10.dp),
                    ) { Text("Download & Print 50×25mm PDF", fontWeight = FontWeight.Bold) }
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = {
                            if (printerMac.isBlank()) { statusMsg = "Enter paired Bluetooth printer MAC first."; return@OutlinedButton }
                            scope.launch {
                                val tspl = LabelGenerator50x25.buildTspl50x25(product.name, "Rs.${product.sellingPrice.toInt()}", product.sku.ifBlank { product.productCode }, barcodeVal, qrVal, copies.toIntOrNull() ?: 1, app.tokenStore.printerDensity)
                                LabelGenerator50x25.sendRawToBluetoothPrinter(ctx, printerMac.trim(), tspl)
                                    .onSuccess { statusMsg = "Sent to thermal printer at 50×25mm." }
                                    .onFailure { statusMsg = "Printer error: ${it.message}" }
                            }
                        },
                        colors = monoOutlinedButtonColors(),
                        border = monoOutlinedBorder(),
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
    var statusFilter by remember { mutableStateOf("all") }
    var loading by remember { mutableStateOf(true) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var packOrder by remember { mutableStateOf<OrderDto?>(null) }
    var packCode by remember { mutableStateOf("") }
    var packMsg by remember { mutableStateOf<String?>(null) }

    fun load(st: String = statusFilter) {
        loading = true
        errorMsg = null
        scope.launch {
            runCatching { app.api.getOrders(if (st == "all") null else st) }
                .onSuccess { r -> if (r.isSuccessful) orders = r.body()?.orders ?: emptyList() else errorMsg = "HTTP ${r.code()}: Failed to load orders." }
                .onFailure { errorMsg = "Network error: ${it.message}" }
            loading = false
        }
    }
    LaunchedEffect(statusFilter) { load(statusFilter) }

    Column(modifier = Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Orders", "${orders.size} Shiv Novelty NX orders", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        Row(modifier = Modifier.horizontalScroll(rememberScrollState()).padding(12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("all", "pending", "processing", "packed", "shipped", "delivered", "cancelled").forEach { st ->
                val sel = statusFilter == st
                Surface(color = if (sel) MonoColors.InkBlack else Color.White, shape = RoundedCornerShape(999.dp), modifier = Modifier.clickable { statusFilter = st }) {
                    Text(st.uppercase(), color = if (sel) Color.White else MonoColors.InkBlack, fontSize = 10.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp))
                }
            }
        }
        if (errorMsg != null) MonoCard(dark = true, modifier = Modifier.padding(horizontal = 14.dp).fillMaxWidth()) { Text(errorMsg!!, color = Color.White, fontSize = 12.sp) }
        if (loading) MonoLoadingBox("Loading orders...")
        else if (orders.isEmpty()) Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { Text("No orders found.", color = MonoColors.MutedText) }
        else LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(orders, key = { it.id }) { o ->
                MonoCard(modifier = Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("#${o.orderId}", fontWeight = FontWeight.Black, fontSize = 14.sp)
                            Text("${o.fullName} · ${o.mobile ?: ""}", fontSize = 12.sp, color = MonoColors.SlateText)
                            Text("Invoice: ${o.invoiceNumber ?: "Pending"} · ${o.items.size} item(s)", fontSize = 11.sp, color = MonoColors.MutedText)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("₹${o.total.toInt()}", fontWeight = FontWeight.Black, fontSize = 15.sp)
                            StatusPill(o.status)
                        }
                    }
                    if (o.items.isNotEmpty()) {
                        Spacer(Modifier.height(6.dp))
                        o.items.forEach { it ->
                            Text("• ${it.title} × ${it.quantity} (₹${it.price.toInt()})", fontSize = 12.sp, color = MonoColors.SlateText)
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(onClick = { packOrder = o; packMsg = null; packCode = "" }, colors = monoOutlinedButtonColors(), border = monoOutlinedBorder(), shape = RoundedCornerShape(8.dp), modifier = Modifier.weight(1f)) {
                            Text("Pack Scan", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack)
                        }
                        val nextStatus = when (o.status.lowercase()) {
                            "pending" -> "confirmed"
                            "confirmed" -> "processing"
                            "processing" -> "packed"
                            "packed" -> "shipped"
                            "shipped" -> "delivered"
                            else -> null
                        }
                        if (nextStatus != null) {
                            Button(
                                onClick = {
                                    scope.launch {
                                        runCatching { app.api.updateOrderStatus(o.id, mapOf("status" to nextStatus)) }
                                        load(statusFilter)
                                    }
                                },
                                colors = monoPrimaryButtonColors(),
                                shape = RoundedCornerShape(8.dp),
                                modifier = Modifier.weight(1f),
                            ) { Text("Mark ${nextStatus.uppercase()}", fontSize = 10.sp, fontWeight = FontWeight.Bold) }
                        }
                    }
                }
            }
        }
    }

    if (packOrder != null) {
        val ord = packOrder!!
        AlertDialog(
            onDismissRequest = { packOrder = null },
            containerColor = Color.White,
            titleContentColor = MonoColors.InkBlack,
            textContentColor = MonoColors.InkBlack,
            title = { Text("Pack Verification #${ord.orderId}", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = packCode, onValueChange = { packCode = it }, label = { Text("Scan / Enter Barcode or SKU") }, colors = monoInputColors(), singleLine = true)
                    if (packMsg != null) Text(packMsg!!, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack)
                }
            },
            confirmButton = {
                Button(
                    colors = monoPrimaryButtonColors(),
                    onClick = {
                        scope.launch {
                            runCatching { app.api.verifyPackItem(ord.id, PackVerifyRequest(packCode.trim())) }
                                .onSuccess { r -> packMsg = if (r.isSuccessful) "VERIFIED (${r.body()?.verifiedQty}/${r.body()?.requiredQty})" else r.body()?.warning ?: "WRONG PRODUCT — does not match this order!" }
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
fun MoreHubScreen(onNavigate: (String) -> Unit, onLogout: () -> Unit) {
    val app = LocalContext.current.applicationContext as SnnxApp
    Column(modifier = Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar(
            title = "Shiv Novelty NX",
            subtitle = "${app.tokenStore.staffName} · ${app.tokenStore.staffRole.uppercase()}",
            leading = {
                Image(
                    painter = painterResource(id = R.drawable.snnx_logo),
                    contentDescription = "Shiv Novelty NX",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(38.dp).clip(RoundedCornerShape(999.dp)),
                )
            },
        )
        LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val menu = listOf(
                Triple("add_product", "Add New Product & Upload Photo", Icons.Outlined.AddBox),
                Triple("orders", "Orders & Packing Verification", Icons.Outlined.ShoppingBag),
                Triple("customers", "Customers", Icons.Outlined.Group),
                Triple("invoices", "Invoices & PDF Download", Icons.Outlined.ReceiptLong),
                Triple("alerts", "Notifications & Smart Alerts", Icons.Outlined.Notifications),
                Triple("ai", "AI Business Assistant", Icons.Outlined.AutoAwesome),
                Triple("audit", "Physical Stock Audit & History", Icons.Outlined.FactCheck),
                Triple("duplicates", "Duplicate SKU / Barcode Detector", Icons.Outlined.ContentCopy),
                Triple("staff_activity", "Staff Scan & Stock Activity", Icons.Outlined.History),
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
                OutlinedButton(onClick = onLogout, colors = monoOutlinedButtonColors(), border = monoOutlinedBorder(), modifier = Modifier.fillMaxWidth().height(48.dp), shape = RoundedCornerShape(10.dp)) {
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
    var loading by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) {
        runCatching { app.api.getCustomers().body()?.customers }.getOrNull()?.let { list = it }
        loading = false
    }
    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Customers", "${list.size} registered", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        if (loading) MonoLoadingBox("Loading customers...")
        else if (list.isEmpty()) Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { Text("No customers registered yet.", color = MonoColors.MutedText) }
        else LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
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
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<InvoiceDto>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var statusMsg by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { app.api.getInvoices().body()?.invoices }.getOrNull()?.let { list = it }
        loading = false
    }
    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Invoices", "${list.size} documents", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        if (statusMsg != null) MonoCard(dark = true, modifier = Modifier.padding(14.dp).fillMaxWidth()) { Text(statusMsg!!, color = Color.White, fontSize = 12.sp) }
        if (loading) MonoLoadingBox("Loading invoices...")
        else if (list.isEmpty()) Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { Text("No invoices generated yet.", color = MonoColors.MutedText) }
        else LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(list, key = { it.dbOrderId }) { inv ->
                MonoCard(Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(inv.invoiceNumber ?: "Order #${inv.orderId}", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text("${inv.fullName ?: "—"} · #${inv.orderId ?: ""}", fontSize = 12.sp, color = MonoColors.MutedText)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("₹${inv.total.toInt()}", fontWeight = FontWeight.Black, fontSize = 14.sp)
                            StatusPill(inv.paymentStatus ?: "PENDING")
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = {
                            statusMsg = "Downloading PDF..."
                            scope.launch {
                                runCatching {
                                    val resp = app.api.downloadInvoicePdf(inv.dbOrderId)
                                    if (!resp.isSuccessful || resp.body() == null) error("HTTP ${resp.code()}")
                                    val file = withContext(Dispatchers.IO) {
                                        val dir = File(ctx.filesDir, "exports").apply { mkdirs() }
                                        val f = File(dir, "invoice_${inv.dbOrderId}.pdf")
                                        resp.body()!!.byteStream().use { inp -> f.outputStream().use { out -> inp.copyTo(out) } }
                                        f
                                    }
                                    val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
                                    ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                                        type = "application/pdf"
                                        putExtra(Intent.EXTRA_STREAM, uri)
                                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                    }, "Share Invoice PDF"))
                                    statusMsg = "PDF ready!"
                                }.onFailure { statusMsg = "PDF error: ${it.message}" }
                            }
                        },
                        colors = monoOutlinedButtonColors(),
                        border = monoOutlinedBorder(),
                        shape = RoundedCornerShape(8.dp),
                    ) { Text("Download & Share PDF", fontSize = 11.sp, color = MonoColors.InkBlack, fontWeight = FontWeight.Bold) }
                }
            }
        }
    }
}

@Composable
fun ProductTimelineScreen(product: VerifiedProduct, onBack: () -> Unit) {
    val app = LocalContext.current.applicationContext as SnnxApp
    var txns by remember { mutableStateOf<List<InventoryTxnDto>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    LaunchedEffect(product.id) {
        runCatching { app.api.getProductTimeline(product.id).body()?.timeline }.getOrNull()?.let { txns = it }
        loading = false
    }
    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Stock Timeline", product.name, leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        if (loading) MonoLoadingBox("Loading movement history...")
        else if (txns.isEmpty()) Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { Text("No stock movements recorded yet.", color = MonoColors.MutedText) }
        else LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(txns, key = { it.id }) { t ->
                MonoCard(Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("${t.actionType.uppercase()} (${t.prevAvailable ?: 0} → ${t.newAvailable ?: 0})", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            Text("${t.reason ?: ""} · ${t.actorName ?: "Staff"}", fontSize = 11.sp, color = MonoColors.MutedText)
                        }
                        Text("${if (t.quantityDelta >= 0) "+" else ""}${t.quantityDelta}", fontWeight = FontWeight.Black, fontSize = 14.sp)
                    }
                }
            }
        }
    }
}

@Composable
fun DuplicatesScreen(onBack: () -> Unit) {
    val app = LocalContext.current.applicationContext as SnnxApp
    var data by remember { mutableStateOf<DuplicatesResponse?>(null) }
    var loading by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) {
        runCatching { app.api.getDuplicates().body() }.getOrNull()?.let { data = it }
        loading = false
    }
    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Duplicate Check", "SKUs & Barcodes within Shiv Novelty NX", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        if (loading) MonoLoadingBox("Scanning catalog for duplicates...")
        else LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            val all = (data?.duplicateSkus ?: emptyList()) + (data?.duplicateBarcodes ?: emptyList())
            if (all.isEmpty()) item { MonoCard(Modifier.fillMaxWidth()) { Text("No duplicate SKUs or barcodes found. Catalog is clean!", fontWeight = FontWeight.Bold) } }
            items(all) { d ->
                MonoCard(dark = true, modifier = Modifier.fillMaxWidth()) {
                    Text("${d.code} (${d.cnt} products)", color = Color.White, fontWeight = FontWeight.Bold)
                    Text(d.titles.joinToString(", "), color = MonoColors.DarkMuted, fontSize = 12.sp)
                }
            }
        }
    }
}

@Composable
fun StaffActivityScreen(onBack: () -> Unit) {
    val app = LocalContext.current.applicationContext as SnnxApp
    var list by remember { mutableStateOf<List<StaffActivityEntry>>(emptyList()) }
    LaunchedEffect(Unit) { runCatching { app.api.getStaffActivity().body()?.activity }.getOrNull()?.let { list = it } }
    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Staff Activity", "Recent Scans & Inventory Changes", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(list) { a ->
                MonoCard(Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("${a.kind}: ${a.ref}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            Text("${a.detail ?: ""} · ${a.actorName ?: "Staff"}", fontSize = 11.sp, color = MonoColors.MutedText)
                        }
                        StatusPill(a.kind)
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
    LaunchedEffect(Unit) { runCatching { app.api.getAlerts().body()?.alerts }.getOrNull()?.let { alerts = it } }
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
                    Text(if (role == "USER") "You" else "Assistant", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = if (role == "USER") MonoColors.DarkMuted else MonoColors.MutedText)
                    Spacer(Modifier.height(2.dp))
                    Text(text, fontSize = 13.sp, color = if (role == "USER") Color.White else MonoColors.InkBlack)
                }
            }
        }
        Row(Modifier.fillMaxWidth().background(Color.White).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(value = query, onValueChange = { query = it }, placeholder = { Text("Ask business question...") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.weight(1f))
            Spacer(Modifier.width(8.dp))
            Button(
                colors = monoPrimaryButtonColors(),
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
    var history by remember { mutableStateOf<List<AuditSessionRecord>>(emptyList()) }
    var reportText by remember { mutableStateOf<String?>(null) }

    fun loadHistory() {
        scope.launch { runCatching { app.api.getAuditHistory().body()?.sessions }.getOrNull()?.let { history = it } }
    }
    LaunchedEffect(Unit) { loadHistory() }

    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("Inventory Audit Mode", "Compare physical count vs system stock", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                MonoCard(Modifier.fillMaxWidth()) {
                    OutlinedTextField(value = code, onValueChange = { code = it }, label = { Text("Barcode / SKU") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(value = qty, onValueChange = { qty = it.filter(Char::isDigit) }, label = { Text("Physical Count") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = { if (code.isNotBlank()) { counts = counts + AuditCountItem(code.trim(), qty.toIntOrNull() ?: 0); code = ""; qty = "1" } },
                            colors = monoSecondaryButtonColors(),
                            modifier = Modifier.weight(1f),
                        ) { Text("Add (${counts.size})", fontWeight = FontWeight.Bold) }
                        Button(
                            onClick = {
                                scope.launch {
                                    val res = runCatching { app.api.submitAudit(AuditSubmitRequest("Mobile Audit", counts)).body() }.getOrNull()
                                    reportText = if (res?.success == true) {
                                        counts = emptyList()
                                        loadHistory()
                                        "Saved! Scanned: ${res.summary.totalScanned}, Matched: ${res.summary.matched}, Discrepancies: ${res.summary.discrepancy}, Unknown: ${res.summary.unknown}."
                                    } else "Submit failed."
                                }
                            },
                            colors = monoPrimaryButtonColors(),
                            enabled = counts.isNotEmpty(),
                            modifier = Modifier.weight(1f),
                        ) { Text("Submit Report", fontWeight = FontWeight.Bold) }
                    }
                }
            }
            if (counts.isNotEmpty()) {
                item { SectionHeader("Pending Audit Entries (${counts.size})") }
                items(counts) { c ->
                    MonoCard(Modifier.fillMaxWidth()) {
                        Row { Text(c.code, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f)); Text("Count: ${c.physicalQty}") }
                    }
                }
            }
            if (reportText != null) item { MonoCard(dark = true, modifier = Modifier.fillMaxWidth()) { Text(reportText!!, color = Color.White, fontSize = 13.sp) } }
            if (history.isNotEmpty()) {
                item { SectionHeader("Previous Audit Sessions") }
                items(history, key = { it.id }) { h ->
                    MonoCard(Modifier.fillMaxWidth()) {
                        Text(h.sessionName ?: "Audit #${h.id}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        Text("Scanned: ${h.totalScanned} · Matched: ${h.matchedCount} · Discrepancies: ${h.discrepancyCount} · Unknown: ${h.unknownCount}", fontSize = 11.sp, color = MonoColors.MutedText)
                    }
                }
            }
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
    var progressPct by remember { mutableStateOf(0) }

    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar("App Updates", "Current Version: v${BuildConfig.VERSION_NAME}", leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } })
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            MonoCard(Modifier.fillMaxWidth()) {
                Text("GitHub Releases Signed Updater", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = MonoColors.InkBlack)
                Spacer(Modifier.height(6.dp))
                Text(status, fontSize = 13.sp, color = MonoColors.SlateText)
                if (downloading) {
                    Spacer(Modifier.height(10.dp))
                    LinearProgressIndicator(
                        progress = { (progressPct / 100f).coerceIn(0f, 1f) },
                        color = MonoColors.InkBlack,
                        trackColor = MonoColors.ChipGrey,
                        modifier = Modifier.fillMaxWidth().height(7.dp),
                    )
                    Spacer(Modifier.height(4.dp))
                    Text("$progressPct% downloaded", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack)
                }
                Spacer(Modifier.height(12.dp))
                Button(
                    colors = monoPrimaryButtonColors(),
                    enabled = !downloading,
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                    shape = RoundedCornerShape(10.dp),
                    onClick = {
                        scope.launch {
                            status = "Checking GitHub Releases..."
                            val backendRel = runCatching { app.api.checkLatestRelease().body() }.getOrNull()
                            val rel = if (backendRel?.available == true) backendRel else GitHubReleaseUpdater.fetchLatestDirectlyFromGitHub()
                            release = rel
                            status = when {
                                rel == null || !rel.available -> "No newer release published yet on GitHub (tag format: snnx-v*)."
                                GitHubReleaseUpdater.isNewerVersion(rel.version) -> "Update available: v${rel.version}\n${rel.releaseNotes.orEmpty()}"
                                else -> "You are up to date (v${BuildConfig.VERSION_NAME})."
                            }
                        }
                    },
                ) { Text("Check for Updates", fontWeight = FontWeight.Bold) }
                if (release?.available == true && GitHubReleaseUpdater.isNewerVersion(release?.version)) {
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        enabled = !downloading,
                        colors = monoOutlinedButtonColors(),
                        border = monoOutlinedBorder(),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                        onClick = {
                            downloading = true
                            progressPct = 0
                            status = "Downloading & verifying SHA-256 + signing certificate..."
                            scope.launch {
                                GitHubReleaseUpdater.downloadAndVerifyApk(ctx, release!!) { pct, _, _ ->
                                    progressPct = pct
                                }
                                    .onSuccess { file ->
                                        GitHubReleaseUpdater.launchInstaller(ctx, file)
                                            .onSuccess { status = "Verified! Opening Android installer..." }
                                            .onFailure { status = it.message ?: "Enable 'Allow from this source' in Settings." }
                                    }
                                    .onFailure { status = "Update error: ${it.message}" }
                                downloading = false
                            }
                        },
                    ) { Text(if (downloading) "Downloading ($progressPct%)..." else "Download & Install Update", color = MonoColors.InkBlack, fontWeight = FontWeight.Bold) }
                }
            }
        }
    }
}
