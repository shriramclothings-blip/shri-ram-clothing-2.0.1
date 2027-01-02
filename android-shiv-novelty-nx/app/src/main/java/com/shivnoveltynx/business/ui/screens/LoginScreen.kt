package com.shivnoveltynx.business.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.shivnoveltynx.business.R
import com.shivnoveltynx.business.SnnxApp
import com.shivnoveltynx.business.data.model.LoginRequest
import com.shivnoveltynx.business.ui.components.MonoCard
import com.shivnoveltynx.business.ui.theme.MonoColors
import com.shivnoveltynx.business.ui.theme.monoInputColors
import com.shivnoveltynx.business.ui.theme.monoPrimaryButtonColors
import kotlinx.coroutines.launch

@Composable
fun LoginScreen(onLoginSuccess: () -> Unit) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()

    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MonoColors.SoftGrey)
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Image(
            painter = painterResource(id = R.drawable.snnx_logo),
            contentDescription = "Shiv Novelty NX",
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .size(104.dp)
                .clip(RoundedCornerShape(22.dp))
                .border(1.5.dp, MonoColors.Hairline, RoundedCornerShape(22.dp)),
        )
        Spacer(Modifier.height(14.dp))
        Text("SHIV NOVELTY NX", fontWeight = FontWeight.Black, fontSize = 22.sp, letterSpacing = 1.sp, color = MonoColors.InkBlack)
        Text("Shop Smart. Live Better.  ·  Control Panel", fontSize = 12.sp, color = MonoColors.MutedText)
        Spacer(Modifier.height(28.dp))

        MonoCard(modifier = Modifier.fillMaxWidth()) {
            Text("Authorized Staff Sign In", fontWeight = FontWeight.Bold, fontSize = 15.sp)
            Text("Shiv Novelty NX workspace only", fontSize = 11.sp, color = MonoColors.MutedText)
            Spacer(Modifier.height(16.dp))

            OutlinedTextField(
                value = email,
                onValueChange = { email = it; error = null },
                label = { Text("Email") },
                singleLine = true,
                colors = monoInputColors(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = password,
                onValueChange = { password = it; error = null },
                label = { Text("Password") },
                singleLine = true,
                colors = monoInputColors(),
                visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth(),
            )
            if (error != null) {
                Spacer(Modifier.height(10.dp))
                Text(error!!, color = MonoColors.InkBlack, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(16.dp))
            Button(
                onClick = {
                    if (email.isBlank() || password.isBlank()) {
                        error = "Enter your email and password."
                        return@Button
                    }
                    loading = true
                    error = null
                    scope.launch {
                        try {
                            val res = app.api.login(LoginRequest(email.trim(), password))
                            val jwt = res.body()?.resolvedToken()
                            if (res.isSuccessful && !jwt.isNullOrBlank()) {
                                app.tokenStore.token = jwt
                                app.tokenStore.staffName = res.body()?.user?.name ?: "Admin"
                                app.tokenStore.staffEmail = res.body()?.user?.email ?: email.trim()
                                app.tokenStore.staffRole = res.body()?.user?.role ?: "admin"
                                onLoginSuccess()
                            } else {
                                error = res.body()?.message ?: "Sign in failed. Verify credentials and tenant access."
                            }
                        } catch (e: Exception) {
                            error = "Network error: ${e.message ?: "Unable to connect"}"
                        } finally {
                            loading = false
                        }
                    }
                },
                enabled = !loading,
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(10.dp),
                colors = monoPrimaryButtonColors(),
            ) {
                Text(if (loading) "Signing In..." else "Sign In", fontWeight = FontWeight.Bold, fontSize = 14.sp)
            }
        }
        Spacer(Modifier.height(20.dp))
        Text("Technology Partner: Dinesh Global Enterprises Pvt. Ltd.", fontSize = 10.sp, color = MonoColors.MutedText)
    }
}
