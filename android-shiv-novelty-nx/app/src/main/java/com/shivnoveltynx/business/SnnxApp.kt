package com.shivnoveltynx.business

import android.app.Application
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.shivnoveltynx.business.data.local.OfflineDatabase
import com.shivnoveltynx.business.data.local.TokenStore
import com.shivnoveltynx.business.data.remote.ApiClient
import com.shivnoveltynx.business.data.remote.SnnxApiService
import com.shivnoveltynx.business.data.sync.InventorySyncWorker
import java.util.concurrent.TimeUnit

class SnnxApp : Application() {
    lateinit var tokenStore: TokenStore
        private set
    lateinit var offlineDb: OfflineDatabase
        private set
    lateinit var api: SnnxApiService
        private set

    override fun onCreate() {
        super.onCreate()
        tokenStore = TokenStore(this)
        offlineDb = OfflineDatabase.get(this)
        api = ApiClient.create(tokenStore)

        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val syncReq = PeriodicWorkRequestBuilder<InventorySyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "snnx_offline_sync",
            ExistingPeriodicWorkPolicy.KEEP,
            syncReq,
        )
    }
}
