package com.shivnoveltynx.business.data.sync

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.shivnoveltynx.business.SnnxApp
import com.shivnoveltynx.business.data.model.InventoryActionRequest

/**
 * Conflict-safe background synchronization worker for queued offline inventory actions.
 * Every queued action carries a unique clientTxnId enforced as a UNIQUE index on the backend.
 */
class InventorySyncWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val app = applicationContext as? SnnxApp ?: return Result.failure()
        if (app.tokenStore.token.isNullOrBlank()) return Result.success()

        val dao = app.offlineDb.pendingActionDao()
        val pending = dao.getAll()
        if (pending.isEmpty()) return Result.success()

        var anyRetry = false
        for (item in pending) {
            try {
                val res = app.api.inventoryAction(
                    InventoryActionRequest(
                        productId = item.productId,
                        variantId = item.variantId,
                        action = item.action,
                        quantity = item.quantity,
                        reason = "${item.reason} [Offline Sync]",
                        toLocation = item.toLocation,
                        clientTxnId = item.clientTxnId,
                    )
                )
                if (res.isSuccessful || res.body()?.duplicate == true) {
                    dao.deleteById(item.clientTxnId)
                } else {
                    anyRetry = true
                }
            } catch (_: Exception) {
                anyRetry = true
            }
        }
        return if (anyRetry) Result.retry() else Result.success()
    }
}
