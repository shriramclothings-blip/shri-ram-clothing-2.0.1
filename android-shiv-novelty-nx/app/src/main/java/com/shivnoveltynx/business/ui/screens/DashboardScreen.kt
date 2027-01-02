package com.shivnoveltynx.business.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.shivnoveltynx.business.R
import com.shivnoveltynx.business.SnnxApp
import com.shivnoveltynx.business.data.model.DashboardResponse
import com.shivnoveltynx.business.ui.components.*
import com.shivnoveltynx.business.ui.theme.MonoColors
import kotlinx.coroutines.launch

@Composable
fun DashboardScreen(
    onOpenAlerts: () -> Unit,
    onOpenOrders: () -> Unit,
    onOpenProducts: () -> Unit,
    onOpenInventory: () -> Unit,
    onOpenCustomers: () -> Unit,
    onOpenInvoices: () -> Unit,
    onOpenAi: () -> Unit,
) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()

    var range by remember { mutableStateOf("today") }
    var data by remember { mutableStateOf<DashboardResponse?>(null) }
    var loading by remember { mutableStateOf(true) }

    fun load(selected: String) {
        loading = true
        scope.launch {
            runCatching { app.api.getDashboard(selected) }.getOrNull()?.body()?.let { data = it }
            loading = false
        }
    }
    LaunchedEffect(range) { load(range) }

    Column(modifier = Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar(
            title = "SHIV NOVELTY NX",
            subtitle = "Business Control Panel",
            leading = {
                Image(
                    painter = painterResource(id = R.drawable.snnx_logo),
                    contentDescription = "Shiv Novelty NX",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(38.dp).clip(RoundedCornerShape(9.dp)),
                )
            },
            trailing = {
                Row {
                    IconButton(onClick = { load(range) }) { Icon(Icons.Outlined.Refresh, null, tint = Color.White) }
                    IconButton(onClick = onOpenAlerts) { Icon(Icons.Outlined.Notifications, null, tint = Color.White) }
                }
            },
        )

        if (loading && data == null) {
            MonoLoadingBox("Loading live Shiv Novelty NX metrics...")
        } else {
            val k = data?.kpis ?: DashboardResponse().kpis
            LazyColumn(
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item {
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        listOf("today" to "Today", "yesterday" to "Yesterday", "7d" to "7 Days", "30d" to "30 Days", "month" to "This Month").forEach { (key, label) ->
                            val active = range == key
                            Surface(
                                color = if (active) MonoColors.InkBlack else MonoColors.Surface,
                                shape = RoundedCornerShape(999.dp),
                                border = androidx.compose.foundation.BorderStroke(1.dp, if (active) MonoColors.InkBlack else MonoColors.Hairline),
                                modifier = Modifier.clickable { range = key },
                            ) {
                                Text(label, color = if (active) Color.White else MonoColors.InkBlack, fontSize = 12.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp))
                            }
                        }
                    }
                }
                item {
                    MonoCard(modifier = Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Period Sales", fontSize = 12.sp, color = MonoColors.MutedText, fontWeight = FontWeight.SemiBold)
                                Text("₹${k.periodSales.toLong()}", fontWeight = FontWeight.Black, fontSize = 28.sp, color = MonoColors.InkBlack)
                                Text("${k.periodOrders} order(s) in range", fontSize = 11.sp, color = MonoColors.SlateText)
                            }
                            TrendLineChart(
                                values = data?.revenueTrend?.map { it.sales } ?: emptyList(),
                                modifier = Modifier.width(120.dp).height(56.dp),
                            )
                        }
                    }
                }
                item {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        MonoStatTile("Total Orders", "${k.totalOrders}", Icons.Outlined.ShoppingBag, Modifier.weight(1f).clickable { onOpenOrders() })
                        MonoStatTile("Pending", "${k.pendingOrders}", Icons.Outlined.PendingActions, Modifier.weight(1f).clickable { onOpenOrders() })
                        MonoStatTile("Completed", "${k.completedOrders}", Icons.Outlined.LocalShipping, Modifier.weight(1f).clickable { onOpenOrders() })
                    }
                }
                item {
                    SectionHeader("Business Overview", "Inventory") { onOpenInventory() }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        MonoStatTile("Products", "${k.totalProducts}", Icons.Outlined.Inventory2, Modifier.weight(1f).clickable { onOpenProducts() })
                        MonoStatTile("Customers", "${k.totalCustomers}", Icons.Outlined.Group, Modifier.weight(1f).clickable { onOpenCustomers() })
                        MonoStatTile("Low Stock", "${k.lowStock}", Icons.Outlined.WarningAmber, Modifier.weight(1f).clickable { onOpenInventory() })
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        MonoStatTile("Out of Stock", "${k.outOfStock}", Icons.Outlined.ErrorOutline, Modifier.weight(1f).clickable { onOpenInventory() })
                        MonoStatTile("Returns", "${k.returnedOrders}", Icons.Outlined.AssignmentReturn, Modifier.weight(1f).clickable { onOpenOrders() })
                        MonoStatTile("Inv. Value", "₹${k.inventoryValue.toLong()}", Icons.Outlined.AccountBalanceWallet, Modifier.weight(1f).clickable { onOpenInvoices() })
                    }
                }
                item {
                    MonoCard(dark = true, modifier = Modifier.fillMaxWidth().clickable { onOpenAi() }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("AI Business Assistant", color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                                Spacer(Modifier.height(2.dp))
                                Text("Ask live stock, order & revenue questions", color = MonoColors.DarkMuted, fontSize = 12.sp)
                                Spacer(Modifier.height(10.dp))
                                Surface(color = Color.White, shape = RoundedCornerShape(8.dp)) {
                                    Text("Open Assistant", color = MonoColors.InkBlack, fontWeight = FontWeight.Bold, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
                                }
                            }
                            Icon(Icons.Outlined.Analytics, null, tint = Color.White, modifier = Modifier.size(44.dp))
                        }
                    }
                }
                if (!data?.recentTransactions.isNullOrEmpty()) {
                    item { SectionHeader("Recent Stock Activity") }
                    data!!.recentTransactions.take(5).forEach { tx ->
                        item(key = "tx-${tx.id}") {
                            MonoCard(modifier = Modifier.fillMaxWidth()) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(tx.productTitle ?: "Product #${tx.productId}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                        Text("${tx.actionType.uppercase()} · by ${tx.actorName ?: "Staff"}", fontSize = 11.sp, color = MonoColors.MutedText)
                                    }
                                    Text(
                                        "${if (tx.quantityDelta >= 0) "+" else ""}${tx.quantityDelta}",
                                        fontWeight = FontWeight.Black, fontSize = 14.sp, color = MonoColors.InkBlack,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
