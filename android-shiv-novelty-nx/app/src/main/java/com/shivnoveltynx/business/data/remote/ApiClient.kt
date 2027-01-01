package com.shivnoveltynx.business.data.remote

import android.os.Build
import com.shivnoveltynx.business.BuildConfig
import com.shivnoveltynx.business.data.local.TokenStore
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

object ApiClient {
    @Volatile
    private var api: SnnxApiService? = null

    fun create(tokenStore: TokenStore): SnnxApiService {
        api?.let { return it }
        synchronized(this) {
            api?.let { return it }

            // Mandatory tenant-isolation & auth header interceptor
            val tenantAndAuth = Interceptor { chain ->
                val reqBuilder = chain.request().newBuilder()
                    .header("X-Tenant-Key", BuildConfig.TENANT_KEY)
                    .header("X-Device-Label", "${Build.MANUFACTURER} ${Build.MODEL}")
                    .header("Accept", "application/json")
                tokenStore.token?.takeIf { it.isNotBlank() }?.let { jwt ->
                    reqBuilder.header("Authorization", "Bearer $jwt")
                }
                chain.proceed(reqBuilder.build())
            }

            val logging = HttpLoggingInterceptor().apply {
                level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BASIC else HttpLoggingInterceptor.Level.NONE
            }

            val client = OkHttpClient.Builder()
                .addInterceptor(tenantAndAuth)
                .addInterceptor(logging)
                .connectTimeout(25, TimeUnit.SECONDS)
                .readTimeout(30, TimeUnit.SECONDS)
                .writeTimeout(30, TimeUnit.SECONDS)
                .build()

            val retrofit = Retrofit.Builder()
                .baseUrl(BuildConfig.API_BASE_URL)
                .client(client)
                .addConverterFactory(GsonConverterFactory.create())
                .build()

            return retrofit.create(SnnxApiService::class.java).also { api = it }
        }
    }
}
