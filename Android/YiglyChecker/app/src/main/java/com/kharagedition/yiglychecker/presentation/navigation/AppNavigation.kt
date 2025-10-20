package com.kharagedition.yiglychecker.presentation.navigation

import HomeScreen
import androidx.compose.runtime.Composable
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import com.kharagedition.yiglychecker.presentation.screens.document.DocumentScreen
import com.kharagedition.yiglychecker.presentation.screens.login.LoginScreen
import com.kharagedition.yiglychecker.presentation.screens.login.LoginViewModel
import com.kharagedition.yiglychecker.presentation.screens.profile.ProfileScreen

sealed class Screen(val route: String) {
    object Login : Screen("login")
    object Home : Screen("home")
    object Profile : Screen("profile")
    object Document : Screen("document/{documentId}") {
        fun createRoute(documentId: String = "") = "document/$documentId"
    }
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

        composable(Screen.Home.route) {
            HomeScreen(
                onProfileClick = {
                    navController.navigate(Screen.Profile.route)
                },
                onDocumentClick = { documentId ->
                    navController.navigate(Screen.Document.createRoute(documentId))
                },
                onNewDocumentClick = {
                    navController.navigate(Screen.Document.createRoute(""))
                }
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

        composable(
            route = Screen.Document.route,
            arguments = listOf(
                navArgument("documentId") {
                    type = NavType.StringType
                    defaultValue = ""
                }
            )
        ) {
            DocumentScreen(
                onBackClick = {
                    navController.popBackStack()
                }
            )
        }
    }
}