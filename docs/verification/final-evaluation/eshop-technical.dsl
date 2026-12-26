workspace "eShopOnWeb" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "eShopOnWeb" "Repository architecture. Observed source languages: C#, JavaScript." {
            e_element_1 = container "eshopwebmvc" "Backend service. Service declared by Docker Compose." "ASP.NET Core" {
                e_element_6 = component "User Interface" "This component renders user-facing screens and interaction flows." "ASP.NET Core"
                e_element_7 = component "API" "This component implements API handling." "ASP.NET Core"
                e_element_8 = component "Domain Services" "This component projects or renders views." "ASP.NET Core"
                e_element_9 = component "Authentication" "Framework or runtime responsibility declaration." "ASP.NET Core"
            }
            e_element_2 = container "eshoppublicapi" "Backend service. Service declared by Docker Compose." "ASP.NET Core" {
                e_element_4 = component "API" "This component implements API handling." "ASP.NET Core"
                e_element_5 = component "Authentication" "Framework or runtime responsibility declaration." "ASP.NET Core"
            }
            e_element_3 = container "sqlserver" "Runtime service. Service declared by Docker Compose."
        }
        e_element_1 -> e_element_3 "Depends on service (Compose depends_on)" "Startup order"
        e_element_2 -> e_element_3 "Depends on service (Compose depends_on)" "Startup order"
        e_element_2 -> e_element_3 "Connects to database"
        e_element_1 -> e_element_3 "Connects to database"
        deploymentEnvironment "Unspecified" {
            d_deployment_0 = deploymentNode "Docker Compose" "Compose services declaration." "Docker Compose" {
                d_deployment_1 = deploymentNode "eshopwebmvc" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_1
                }
                d_deployment_2 = deploymentNode "eshoppublicapi" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_2
                }
                d_deployment_3 = deploymentNode "sqlserver" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_3
                }
            }
        }
    }
    views {
        systemContext e_system "SystemContext" {
            include *
            autolayout lr
        }
        container e_system "Containers" {
            include *
            autolayout lr
        }
        component e_element_1 "Components_element_1" {
            include *
            autolayout lr
        }
        component e_element_2 "Components_element_2" {
            include *
            autolayout lr
        }
        deployment e_system "Unspecified" "Deployment" {
            include *
            autolayout lr
        }
    }
}
