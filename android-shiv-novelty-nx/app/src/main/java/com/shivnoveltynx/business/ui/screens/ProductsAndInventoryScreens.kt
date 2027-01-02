package com.shivnoveltynx.business.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.shivnoveltynx.business.SnnxApp
import com.shivnoveltynx.business.data.model.InventoryOverviewResponse
import com.shivnoveltynx.business.data.model.ProductListItem
import com.shivnoveltynx.business.data.model.VerifiedProduct
import com.shivnoveltynx.business.ui.components.*
import com.shivnoveltynx.business.ui.theme.MonoColors
import com.shivnoveltynx.business.ui.theme.monoOutlinedBorder
import com.shivnoveltynx.business.ui.theme.monoOutlinedButtonColors
import com.shivnoveltynx.business.ui.theme.monoPrimaryButtonColors
import kotlinx.coroutines.launch

@Composable
fun ProductsScreen(
    onAddProduct: () -> Unit,
    onEditProduct: (VerifiedProduct) -> Unit,
    onOpenLabel: (VerifiedProduct) -> Unit,
    onOpenTimeline: (VerifiedProduct) -> Unit,
    onOpenScanner: () -> Unit,
) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()

    var search by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("ALL") }
    var items by remember { mutableStateOf<List<ProductListItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var selectedItem by remember { mutableStateOf<ProductListItem?>(null) }

    fun load(q: String = search) {
        loading = true
        errorMsg = null
        scope.launch {
            runCatching { app.api.getProducts(q.ifBlank { null }) }
                .onSuccess { res ->
                    if (res.isSuccessful && res.body() != null) {
                        items = res.body()!!.products
                    } else {
                        errorMsg = "HTTP ${res.code()}: Could not load products."
                    }
                }
                .onFailure { errorMsg = "Network error: ${it.message}" }
            loading = false
        }
    }
    LaunchedEffect(Unit) { load("") }

    val filtered = remember(items, filter) {
        when (filter) {
            "IN_STOCK" -> items.filter { it.availableStock > it.minStockThreshold }
            "LOW_STOCK" -> items.filter { it.availableStock in 1..it.minStockThreshold }
            "OUT" -> items.filter { it.availableStock <= 0 }
            else -> items
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        Column(modifier = Modifier.fillMaxSize()) {
            MonoTopBar(
                title = "Products",
                subtitle = "${filtered.size} Shiv Novelty NX items",
                trailing = {
                    Row {
                        IconButton(onClick = { load(search) }) { Icon(Icons.Outlined.Refresh, null, tint = Color.White) }
                        IconButton(onClick = onOpenScanner) { Icon(Icons.Outlined.QrCodeScanner, null, tint = Color.White) }
                    }
                },
            )
            Column(modifier = Modifier.padding(14.dp)) {
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it; load(it) },
                    placeholder = { Text("Search name, SKU, barcode, category...") },
                    leadingIcon = { Icon(Icons.Outlined.Search, null) },
                    singleLine = true,
                    shape = RoundedCornerShape(10.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = MonoColors.InkBlack,
                        unfocusedTextColor = MonoColors.InkBlack,
                        focusedContainerColor = Color.White,
                        unfocusedContainerColor = Color.White,
                        focusedBorderColor = MonoColors.InkBlack,
                        unfocusedBorderColor = MonoColors.InputBorder,
                        focusedPlaceholderColor = MonoColors.MutedText,
                        unfocusedPlaceholderColor = MonoColors.MutedText,
                        cursorColor = MonoColors.InkBlack,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(10.dp))
                Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("ALL" to "All (${items.size})", "IN_STOCK" to "In Stock", "LOW_STOCK" to "Low Stock", "OUT" to "Out of Stock").forEach { (k, lbl) ->
                        val sel = filter == k
                        Surface(
                            color = if (sel) MonoColors.InkBlack else Color.White,
                            shape = RoundedCornerShape(999.dp),
                            modifier = Modifier.clickable { filter = k },
                        ) {
                            Text(lbl, color = if (sel) Color.White else MonoColors.InkBlack, fontSize = 12.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
                        }
                    }
                }
            }

            if (errorMsg != null) {
                MonoCard(dark = true, modifier = Modifier.padding(horizontal = 14.dp).fillMaxWidth()) {
                    Text(errorMsg!!, color = Color.White, fontSize = 12.sp)
                }
                Spacer(Modifier.height(8.dp))
            }

            if (loading) {
                MonoLoadingBox("Loading products...")
            } else if (filtered.isEmpty()) {
                Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
                    Text("No products found. Tap + to add your first product.", color = MonoColors.MutedText, fontSize = 13.sp)
                }
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 4.dp, bottom = 88.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(filtered, key = { it.id }) { p ->
                        MonoCard(modifier = Modifier.fillMaxWidth().clickable { selectedItem = p }) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                AsyncImage(
                                    model = p.image,
                                    contentDescription = p.name,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.size(64.dp).background(MonoColors.SoftGrey, RoundedCornerShape(8.dp)),
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(p.name, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1)
                                    Text("SKU: ${p.sku ?: p.productCode ?: "SNX-${p.id}"}  •  Stock: ${p.availableStock}", fontFamily = FontFamily.Monospace, fontSize = 11.sp, color = MonoColors.MutedText)
                                    Spacer(Modifier.height(4.dp))
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text("₹${(if (p.sellingPrice > 0) p.sellingPrice else p.price).toInt()}", fontWeight = FontWeight.Black, fontSize = 14.sp)
                                        if (p.mrp > p.sellingPrice && p.sellingPrice > 0) {
                                            Text("₹${p.mrp.toInt()}", fontSize = 12.sp, color = MonoColors.MutedText, textDecoration = TextDecoration.LineThrough)
                                        }
                                        StatusPill(p.availabilityStatus)
                                    }
                                }
                                IconButton(onClick = { selectedItem = p }) {
                                    Icon(Icons.Outlined.MoreVert, null, tint = MonoColors.InkBlack)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Signature Monochrome + Add Product FAB (matches mockup!)
        FloatingActionButton(
            onClick = onAddProduct,
            containerColor = MonoColors.InkBlack,
            contentColor = Color.White,
            shape = CircleShape,
            modifier = Modifier.align(Alignment.BottomEnd).padding(18.dp).size(58.dp),
        ) {
            Icon(Icons.Outlined.Add, contentDescription = "Add Product", modifier = Modifier.size(28.dp))
        }
    }

    if (selectedItem != null) {
        val p = selectedItem!!
        val vp = p.toVerifiedProduct()
        AlertDialog(
            onDismissRequest = { selectedItem = null },
            containerColor = Color.White,
            titleContentColor = MonoColors.InkBlack,
            textContentColor = MonoColors.InkBlack,
            title = { Text(p.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, maxLines = 2) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("SKU: ${vp.sku}  •  Available: ${p.availableStock}", fontSize = 12.sp, color = MonoColors.MutedText)
                    HorizontalDivider()
                    TextButton(onClick = { selectedItem = null; onEditProduct(vp) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Edit Product & Upload Photo", color = MonoColors.InkBlack, fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth())
                    }
                    TextButton(onClick = { selectedItem = null; onOpenLabel(vp) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Barcode / QR Label (50mm × 25mm)", color = MonoColors.InkBlack, fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth())
                    }
                    TextButton(onClick = { selectedItem = null; onOpenTimeline(vp) }, modifier = Modifier.fillMaxWidth()) {
                        Text("View Stock Movement Timeline", color = MonoColors.InkBlack, fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth())
                    }
                    TextButton(
                        onClick = {
                            val delId = p.id
                            selectedItem = null
                            scope.launch {
                                runCatching { app.api.deleteProduct(delId) }
                                load(search)
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Delete Product", color = MonoColors.ErrorRed, fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth())
                    }
                }
            },
            confirmButton = { TextButton(onClick = { selectedItem = null }) { Text("Close", color = MonoColors.InkBlack) } },
        )
    }
}

@Composable
fun InventoryScreen(
    onOpenScanner: () -> Unit,
    onOpenDuplicates: () -> Unit,
    onOpenAudit: () -> Unit,
) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()

    var data by remember { mutableStateOf<InventoryOverviewResponse?>(null) }
    var pendingCount by remember { mutableStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    fun load() {
        loading = true
        errorMsg = null
        scope.launch {
            runCatching { app.api.getInventoryOverview() }
                .onSuccess { r -> if (r.isSuccessful) data = r.body() else errorMsg = "HTTP ${r.code()}: Could not load inventory." }
                .onFailure { errorMsg = "Network error: ${it.message}" }
            pendingCount = app.offlineDb.pendingActionDao().count()
            loading = false
        }
    }
    LaunchedEffect(Unit) { load() }

    Column(modifier = Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar(
            title = "Inventory",
            subtitle = if (pendingCount > 0) "$pendingCount offline action(s) queued" else "Live synchronized stock",
            trailing = {
                Row {
                    IconButton(onClick = { load() }) { Icon(Icons.Outlined.Refresh, null, tint = Color.White) }
                    IconButton(onClick = onOpenScanner) { Icon(Icons.Outlined.QrCodeScanner, null, tint = Color.White) }
                }
            },
        )
        if (errorMsg != null) {
            MonoCard(dark = true, modifier = Modifier.padding(14.dp).fillMaxWidth()) { Text(errorMsg!!, color = Color.White, fontSize = 12.sp) }
        }
        if (loading && data == null) {
            MonoLoadingBox("Loading live inventory...")
        } else {
            val s = data?.summary ?: InventoryOverviewResponse().summary
            val healthPct = if (s.totalStock > 0) ((s.availableStock * 100f) / s.totalStock).toInt().coerceIn(0, 100) else 0
            LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item {
                    MonoCard(modifier = Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.Inventory2, null, modifier = Modifier.size(30.dp))
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Total Stock", fontSize = 12.sp, color = MonoColors.MutedText)
                                Text("${s.totalStock}", fontWeight = FontWeight.Black, fontSize = 26.sp)
                            }
                            StatusPill("$healthPct%")
                        }
                        Spacer(Modifier.height(10.dp))
                        LinearProgressIndicator(
                            progress = { healthPct / 100f },
                            color = MonoColors.InkBlack,
                            trackColor = MonoColors.ChipGrey,
                            modifier = Modifier.fillMaxWidth().height(7.dp),
                        )
                    }
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = onOpenAudit, colors = monoPrimaryButtonColors(), shape = RoundedCornerShape(10.dp), modifier = Modifier.weight(1f)) {
                            Text("Physical Audit", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(onClick = onOpenDuplicates, colors = monoOutlinedButtonColors(), border = monoOutlinedBorder(), shape = RoundedCornerShape(10.dp), modifier = Modifier.weight(1f)) {
                            Text("Duplicate Check", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack)
                        }
                    }
                }
                item {
                    MonoCard(modifier = Modifier.fillMaxWidth()) {
                        Text("Stock Overview", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        Spacer(Modifier.height(8.dp))
                        OverviewRow("Available Stock", "${s.availableStock}")
                        OverviewRow("Low Stock Products", "${s.lowStockCount}")
                        OverviewRow("Out of Stock Products", "${s.outOfStockCount}")
                        OverviewRow("Reserved Stock", "${s.reservedStock}")
                        OverviewRow("Damaged Stock", "${s.damagedStock}")
                        OverviewRow("Inventory Value", "₹${s.inventoryValue.toLong()}")
                    }
                }
                if (!data?.attentionItems.isNullOrEmpty()) {
                    item { SectionHeader("Requires Attention") }
                    items(data!!.attentionItems, key = { it.id }) { a ->
                        MonoCard(modifier = Modifier.fillMaxWidth()) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(a.title, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Text("SKU: ${a.sku ?: a.productCode ?: "—"} · Min: ${a.minStockThreshold}", fontSize = 11.sp, color = MonoColors.MutedText)
                                }
                                StatusPill(if (a.availableStock <= 0) "OUT OF STOCK" else "${a.availableStock} LEFT")
                            }
                        }
                    }
                }
                if (!data?.recentTransactions.isNullOrEmpty()) {
                    item { SectionHeader("Recent Updates") }
                    items(data!!.recentTransactions, key = { it.id }) { tx ->
                        MonoCard(modifier = Modifier.fillMaxWidth()) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(tx.productTitle ?: "Product #${tx.productId}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Text("${tx.actionType.uppercase()} · ${tx.reason ?: ""}", fontSize = 11.sp, color = MonoColors.MutedText)
                                }
                                Text("${if (tx.quantityDelta >= 0) "+" else ""}${tx.quantityDelta} Stock", fontWeight = FontWeight.ExtraBold, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun OverviewRow(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, fontSize = 13.sp, color = MonoColors.SlateText, modifier = Modifier.weight(1f))
        Text(value, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold, color = MonoColors.InkBlack)
    }
}
