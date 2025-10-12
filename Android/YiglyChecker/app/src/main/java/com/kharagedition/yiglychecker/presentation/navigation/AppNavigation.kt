package com.kharagedition.yiglychecker.presentation.navigation

import androidx.compose.runtime.Composable
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import com.kharagedition.yiglychecker.presentation.screens.home.HomeScreen
import com.kharagedition.yiglychecker.presentation.screens.login.LoginScreen
import com.kharagedition.yiglychecker.presentation.screens.login.LoginViewModel
import com.kharagedition.yiglychecker.presentation.screens.profile.ProfileScreen

sealed class Screen(val route: String) {
    object Login : Screen("login")
    object Home : Screen("home")
    object Profile : Screen("profile")
}
@Composable
fun AppNavigation() {
    val navController = rememberNavController()
    val authRepository: AuthRepository = hiltViewModel<LoginViewModel>().authRepository

    val startDestination = if (authRepository.isUserLoggedIn()) {
        "home"
    } else {
        "login"
    }

    NavHost(navController = navController, startDestination = startDestination) {
        composable("login") {
            LoginScreen(
                onLoginSuccess = {
                    navController.navigate("home") {
                        popUpTo("login") { inclusive = true }
                    }
                }
            )
        }

        composable("home") {
            HomeScreen(
                onProfileClick = { navController.navigate("profile") }
            )
        }

        composable("profile") {
            ProfileScreen(
                onBackClick = { navController.popBackStack() },
                onLogout = {
                    navController.navigate("login") {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
    }
}