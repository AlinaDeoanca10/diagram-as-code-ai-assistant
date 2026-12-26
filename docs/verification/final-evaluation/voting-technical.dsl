workspace "example-voting-app" "Architecture extracted from static repository evidence." {
    model {
        e_system = softwareSystem "example-voting-app" "Repository architecture. Observed source languages: JavaScript, Python, C#." {
            e_element_1 = container "vote" "Backend service. Service declared by Docker Compose." "Flask" {
                e_element_15 = component "API" "This component implements API handling." "Flask"
                e_element_16 = component "Data Access" "Client call names a connection target." "Flask"
            }
            e_element_2 = container "result" "Backend service. Service declared by Docker Compose." "Express" {
                e_element_12 = component "Application Runtime" "Framework entry point." "Express"
                e_element_13 = component "User Interface" "This component renders user-facing screens and interaction flows." "Express"
            }
            e_element_3 = container "worker" "Runtime service. Service declared by Docker Compose." ".NET SDK" {
                e_element_14 = component "Application Runtime" "Executable entry point." ".NET SDK"
            }
            e_element_4 = container "redis" "Cache or data store. Service declared by Docker Compose." "Redis"
            e_element_5 = container "db" "Database. Service declared by Docker Compose." "PostgreSQL"
            e_element_6 = container "db (kubernetes)" "Database. Container declared in a Kubernetes Deployment." "PostgreSQL"
            e_element_7 = container "redis (kubernetes)" "Cache or data store. Container declared in a Kubernetes Deployment." "Redis"
            e_element_8 = container "result (kubernetes)" "Runtime service. Container declared in a Kubernetes Deployment."
            e_element_9 = container "vote (kubernetes)" "Runtime service. Container declared in a Kubernetes Deployment."
            e_element_10 = container "worker (kubernetes)" "Runtime service. Container declared in a Kubernetes Deployment."
            e_element_11 = container "seed-data" "Runtime service. Dockerfile image recipe; runtime placement is unspecified." "Python"
        }
        e_element_1 -> e_element_4 "Depends on service (Compose depends_on)" "Startup order"
        e_element_2 -> e_element_5 "Depends on service (Compose depends_on)" "Startup order"
        e_element_3 -> e_element_4 "Depends on service (Compose depends_on)" "Startup order"
        e_element_3 -> e_element_5 "Depends on service (Compose depends_on)" "Startup order"
        e_element_16 -> e_element_4 "Connects to cache"
        deploymentEnvironment "Unspecified" {
            d_deployment_0 = deploymentNode "Docker Compose" "Compose services declaration." "Docker Compose" {
                d_deployment_1 = deploymentNode "vote" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_1
                }
                d_deployment_2 = deploymentNode "result" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_2
                }
                d_deployment_3 = deploymentNode "worker" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_3
                }
                d_deployment_4 = deploymentNode "redis" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_4
                }
                d_deployment_5 = deploymentNode "db" "Service declared by Docker Compose." "Docker container" {
                    containerInstance e_element_5
                }
                d_deployment_6 = deploymentNode "seed" "Optional tooling or service. Compose profiles: seed." "Docker service (optional profile)" {
                }
                d_deployment_7 = deploymentNode "Volume: db-data" "Named persistent volume mounted by db." "Docker persistent volume" {
                }
            }
            d_deployment_8 = deploymentNode "Kubernetes: default" "Kubernetes Deployment workload declaration." "Kubernetes namespace" {
                d_deployment_9 = deploymentNode "db" "Kubernetes Deployment workload declaration." "Deployment" {
                    containerInstance e_element_6
                }
                d_deployment_10 = deploymentNode "redis" "Kubernetes Deployment workload declaration." "Deployment" {
                    containerInstance e_element_7
                }
                d_deployment_11 = deploymentNode "result" "Kubernetes Deployment workload declaration." "Deployment" {
                    containerInstance e_element_8
                }
                d_deployment_12 = deploymentNode "vote" "Kubernetes Deployment workload declaration." "Deployment" {
                    containerInstance e_element_9
                }
                d_deployment_13 = deploymentNode "worker" "Kubernetes Deployment workload declaration." "Deployment" {
                    containerInstance e_element_10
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
        component e_element_3 "Components_element_3" {
            include *
            autolayout lr
        }
        deployment e_system "Unspecified" "Deployment" {
            include *
            autolayout lr
        }
    }
}
