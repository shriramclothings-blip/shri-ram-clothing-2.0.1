package com.shivnoveltynx.business.data.local

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase

@Entity(tableName = "cached_products")
data class CachedProductEntity(
    @PrimaryKey val id: Int,
    val name: String,
    val sku: String,
    val barcode: String?,
    val qrIdentifier: String?,
    val productCode: String,
    val category: String,
    val sellingPrice: Double,
    val mrp: Double,
    val availableStock: Int,
    val reservedStock: Int,
    val damagedStock: Int,
    val totalStock: Int,
    val locationLabel: String,
    val imageUrl: String?,
    val availabilityStatus: String,
    val syncedAtMs: Long,
)

@Entity(tableName = "pending_stock_actions")
data class PendingStockActionEntity(
    @PrimaryKey val clientTxnId: String,
    val productId: Int,
    val variantId: Int?,
    val action: String,
    val quantity: Int,
    val reason: String,
    val toLocation: String?,
    val createdAtMs: Long,
)

@Dao
interface CachedProductDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<CachedProductEntity>)

    @Query("""
        SELECT * FROM cached_products
        WHERE UPPER(COALESCE(barcode, '')) = UPPER(:code)
           OR UPPER(COALESCE(qrIdentifier, '')) = UPPER(:code)
           OR UPPER(sku) = UPPER(:code)
           OR UPPER(productCode) = UPPER(:code)
           OR CAST(id AS TEXT) = :code
        LIMIT 1
    """)
    suspend fun findByCode(code: String): CachedProductEntity?

    @Query("SELECT * FROM cached_products ORDER BY syncedAtMs DESC")
    suspend fun getAll(): List<CachedProductEntity>
}

@Dao
interface PendingActionDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun enqueue(item: PendingStockActionEntity)

    @Query("SELECT * FROM pending_stock_actions ORDER BY createdAtMs ASC")
    suspend fun getAll(): List<PendingStockActionEntity>

    @Query("DELETE FROM pending_stock_actions WHERE clientTxnId = :id")
    suspend fun deleteById(id: String)

    @Query("SELECT COUNT(*) FROM pending_stock_actions")
    suspend fun count(): Int
}

@Database(
    entities = [CachedProductEntity::class, PendingStockActionEntity::class],
    version = 1,
    exportSchema = false,
)
abstract class OfflineDatabase : RoomDatabase() {
    abstract fun productDao(): CachedProductDao
    abstract fun pendingActionDao(): PendingActionDao

    companion object {
        @Volatile
        private var INSTANCE: OfflineDatabase? = null

        fun get(context: Context): OfflineDatabase =
            INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    OfflineDatabase::class.java,
                    "snnx_offline_cache.db",
                ).fallbackToDestructiveMigration().build().also { INSTANCE = it }
            }
    }
}
